import*as DB from'./db.js';import*as C from'./calc.js';import*as B from'./backup.js';
const $=s=>document.querySelector(s),today=()=>new Date().toISOString().slice(0,10);
const S={tab:'home',dir:'owe',dur:'Monthly',sp:'Month',sort:'due',filt:'all',person:null,att:null,set:{id:'main',currency:'UGX',dur:'Monthly',theme:'auto',sample:false,lastBackup:null,fb:''},d:{}};
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const money=n=>S.set.currency+' '+Math.round(n||0).toLocaleString();
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const sum=(a,f)=>a.reduce((s,x)=>s+f(x),0);
const CATS=['Food','Rent','Transport','Bills','Health','Other','Salary'];
// ---------- feedback ----------
function toast(msg,undo){const t=document.createElement('div');t.className='toast';t.textContent=msg;
 if(undo){const b=document.createElement('button');b.textContent='Undo';b.onclick=()=>{undo();t.remove()};t.append(b)}
 $('#toasts').append(t);setTimeout(()=>t.remove(),undo?8000:4000)}
// ---------- data helpers ----------
const refresh=async s=>S.d[s]=await DB.all(s);
const put=async(s,o)=>{await DB.put(s,o);await refresh(s);const t=new Date();$('#saved').textContent='✔ Saved '+t.toTimeString().slice(0,5)};
async function remove(s,o,label){await DB.del(s,o.id);await refresh(s);render();toast(label+' deleted.',async()=>{await put(s,o);render()})}
const getOne=(s,id)=>S.d[s].find(x=>x.id===id);
// ---------- generic form dialog ----------
function form(title,fields,ok,btn='Save'){const d=document.createElement('dialog');
 d.innerHTML=`<form><h2>${title}</h2>${fields.map(f=>`<label>${f.l}${f.t==='select'?`<select name="${f.k}">${f.o.map(o=>`<option${o==f.v?' selected':''}>${o}</option>`).join('')}</select>`:
 `<input name="${f.k}" type="${{date:'date',password:'password',secret:'password',email:'email'}[f.t]||'text'}"${f.t==='number'?' inputmode="decimal"':''}${f.t==='password'?' inputmode="numeric" autocomplete="off" maxlength="8"':''} value="${esc(f.v??'')}"${f.r?' required':''}>`}${f.h?`<small>${f.h}</small>`:''}</label>`).join('')}
 <p class="err" role="alert"></p><div class="row"><button class="primary">${btn}</button><button type="button" class="ghost">Cancel</button></div></form>`;
 document.body.append(d);d.showModal();d.querySelector('.ghost').onclick=()=>{d.close();d.remove()};
 d.querySelector('form').onsubmit=async e=>{e.preventDefault();const v={};
  for(const f of fields){let x=new FormData(e.target).get(f.k).trim();
   if(f.t==='number'){if(x===''&&!f.r)x=0;else{x=Number(x);if(!isFinite(x)||x<0||(f.r&&x<=0))return d.querySelector('.err').textContent=`${f.l}: enter a number above 0.`}}
   v[f.k]=x}
  const err=await ok(v);if(err)return d.querySelector('.err').textContent=err;d.close();d.remove();render()}}
// ---------- reminders ----------
function budgetUse(){const m=today().slice(0,7);return S.d.budgets.map(b=>{const spent=sum(S.d.txns.filter(t=>t.type==='expense'&&t.cat===b.id&&t.date.startsWith(m)),t=>t.amount);return{...b,spent,pct:spent/b.limit*100}})}
function reminders(){const t=today(),r=[];
 for(const d of S.d.debts){const rem=C.remaining(d);if(!rem)continue;const st=C.debtStatus(d,t),left=C.daysBetween(t,d.due);
  const who=d.dir==='owe'?'You owe':'Owed to you by';
  if(st.key==='overdue')r.push({k:0,t:`⚠ ${who} ${d.person}: ${money(rem)}, ${-left} days late`});
  else if(left<=(d.remind||3))r.push({k:1,t:`⏰ ${who} ${d.person}: ${money(rem)} due in ${left} days`});
  if(d.plan!=='Lump sum'&&d.next&&d.next<=t)r.push({k:1,t:`⏰ Installment of ${money(d.inst)} for ${d.person} is due`})}
 for(const i of S.d.investments){const left=C.daysBetween(t,i.maturity);if(left>=0&&left<=14)r.push({k:2,t:`📈 ${i.name} matures in ${left} days`})}
 for(const b of budgetUse())if(b.pct>=80)r.push({k:2,t:`${b.pct>=100?'⛔':'⚠'} ${b.id} budget ${b.pct>=100?'is over its limit':'is at '+Math.round(b.pct)+'%'}`});
 return r.sort((a,b)=>a.k-b.k)}
// ---------- views ----------
const bar=(p,cls='')=>`<div class="bar ${cls}" role="progressbar" aria-valuenow="${Math.round(p)}" aria-valuemin="0" aria-valuemax="100"><i style="width:${Math.min(100,p)}%"></i></div>`;
const empty=(t)=>`<p class="empty">${t}</p>`;
const owe=dir=>S.d.debts.filter(d=>d.dir===dir),rems=dir=>sum(owe(dir),C.remaining);
const bal=()=>sum(S.d.accounts,a=>a.balance),inv=()=>sum(S.d.investments,C.principal);
function home(){const rs=reminders(),exp=sum(S.d.txns.filter(t=>t.type==='expense'&&t.recurring),t=>t.amount),em=C.emergencyMonths(bal(),exp),
 net=bal()+inv()-rems('owe')+rems('owed'),er=sum(S.d.investments,i=>C.expectedProfit(i,S.dur)),lb=S.set.lastBackup,old=!lb||C.daysBetween(lb.slice(0,10),today())>7;
 return`<div class="card"><h2>Net worth</h2><div class="big ${net<0?'red':'grn'}">${net<0?'▼':'▲'} ${money(net)}</div><small>Accounts + investments − what I owe + owed to me</small></div>
 <div class="grid"><div class="card"><small>I owe</small><div class="big red">▼ ${money(rems('owe'))}</div></div><div class="card"><small>Owed to me</small><div class="big grn">▲ ${money(rems('owed'))}</div></div>
 <div class="card"><small>Total invested</small><div class="big">${money(inv())}</div></div><div class="card"><small>Expected returns (${S.dur.toLowerCase()})</small><div class="big grn">${money(er)}</div></div>
 <div class="card"><small>Projected savings (month)</small><div class="big">${money(C.projectSavings(C.monthlyNet(S.d.txns),'Month'))}</div></div>
 <div class="card"><small>Emergency fund</small><div class="big">${em==null?'Add recurring expenses':em.toFixed(1)+' months'}</div></div></div>
 <div class="card" style="margin-top:12px"><h2>Due soon</h2>${rs.length?rs.slice(0,6).map(r=>`<p>${r.t}</p>`).join(''):empty('Nothing due. Add a debt or an investment to see reminders here.')}</div>
 <div class="card"><small>${lb?'Last backup: '+lb.slice(0,10):'No backup yet'}</small>${old?'<p>⚠ Your last backup is more than 7 days old. Open Settings to download one.</p>':''}</div>`}
function debtCard(d){const t=today(),st=C.debtStatus(d,t),rem=C.remaining(d),pay=C.payoffDate(d,t),open=S.open===d.id,isOwe=d.dir==='owe';
 return`<div class="card"><h3>${esc(d.person)} <span class="tag ${st.key==='overdue'?'red':st.key==='paid'?'grn':''}">${st.icon} ${st.text}</span></h3>
 <div>${money(d.amount)} total · <b>${money(rem)} remaining</b></div>${bar(C.percentPaid(d),st.key==='overdue'?'bad':'')}<small>${Math.round(C.percentPaid(d))}% paid · due ${d.due||'—'}${pay&&rem?' · estimated payoff '+pay:''}</small>
 ${d.note?`<p>${esc(d.note)}</p>`:''}${d.plan!=='Lump sum'?`<small>${d.plan} installments of ${money(d.inst)}, next ${d.next||'—'}</small>`:''}
 <div class="row"><button class="primary" data-a="pay" data-id="${d.id}" ${rem?'':'disabled'}>Add payment</button><button data-a="full" data-id="${d.id}" ${rem?'':'disabled'}>${isOwe?'Mark as paid':'Mark as received'}</button>
 <button class="ghost" data-a="hist" data-id="${d.id}">${open?'Hide':'Show'} payments (${d.payments.length})</button>${getOne('files',d.id)?`<button class="ghost" data-a="viewatt" data-id="${d.id}">View agreement</button><button class="danger" data-a="delatt" data-id="${d.id}">Remove agreement</button>`:`<button class="ghost" data-a="attach" data-id="${d.id}">Attach agreement</button>`}<button class="ghost" data-a="adddebt" data-id="${d.id}">Edit debt</button><button class="danger" data-a="deldebt" data-id="${d.id}">Delete debt</button></div>
 ${open?(d.payments.length?d.payments.map(p=>`<div class="row"><span>${p.date} · ${money(p.amount)} · ${p.method}${p.note?' · '+esc(p.note):''}</span><button class="ghost" data-a="editpay" data-id="${d.id}" data-x="${p.id}">Edit payment</button><button class="danger" data-a="delpay" data-id="${d.id}" data-x="${p.id}">Delete payment</button></div>`).join(''):empty('No payments yet.')):''}</div>`}
function debts(){const t=today(),all=owe(S.dir),st=d=>C.debtStatus(d,t).key,ord={overdue:0,active:1,paid:2},
 srt={due:(a,b)=>(a.due||'9').localeCompare(b.due||'9'),amount:(a,b)=>C.remaining(b)-C.remaining(a),person:(a,b)=>a.person.localeCompare(b.person),status:(a,b)=>ord[st(a)]-ord[st(b)]},
 L=all.filter(d=>(S.filt==='all'||st(d)===S.filt)&&(!S.person||d.person===S.person)).sort(srt[S.sort]),
 od=all.filter(d=>st(d)==='overdue'),wk=all.filter(d=>C.remaining(d)&&d.due>=t&&C.daysBetween(t,d.due)<=7),mo=all.filter(d=>C.remaining(d)&&d.due>=t&&C.daysBetween(t,d.due)<=30),
 people=[...new Set(all.map(d=>d.person))],opt=(v,l)=>`<option value="${v}"${v===S.sort||v===S.filt?' selected':''}>${l}</option>`;
 return`<div class="seg"><button data-a="dir" data-id="owe" aria-pressed="${S.dir==='owe'}">I owe</button><button data-a="dir" data-id="owed" aria-pressed="${S.dir==='owed'}">Owed to me</button></div>
 <div class="card"><small>Due this week</small> <b>${money(sum(wk,C.remaining))}</b> · <small>this month</small> <b>${money(sum(mo,C.remaining))}</b><br><span class="red">⚠ Overdue: ${money(sum(od,C.remaining))}</span></div>
 ${people.length?`<div class="row">${people.map(p=>`<button class="${S.person===p?'primary':'ghost'}" data-a="person" data-id="${esc(p)}">${esc(p)}</button>`).join('')}${S.person?'<button data-a="person" data-id="">Show all people</button>':''}</div>`:''}
 ${S.person?`<div class="card"><h2>${esc(S.person)}: all debts together</h2>Total ${money(sum(L,d=>d.amount))} · Paid ${money(sum(L,C.paidTotal))} · <b>Remaining ${money(sum(L,C.remaining))}</b>${bar(sum(L,C.paidTotal)/(sum(L,d=>d.amount)||1)*100)}</div>`:''}
 <div class="row"><label>Sort by<select id="sort">${opt('due','Due date')}${opt('amount','Amount left')}${opt('person','Person')}${opt('status','Status')}</select></label><label>Show<select id="filt">${opt('all','All')}${opt('active','Active')}${opt('overdue','Overdue')}${opt('paid','Paid')}</select></label></div>
 ${L.length?L.map(debtCard).join(''):empty(all.length?'No debts match this filter.':S.dir==='owe'?'You owe nobody. Tap + to record money you borrowed.':'Nobody owes you. Tap + to record money you lent.')}`}
function invest(){return`<div class="seg">${Object.keys(C.PERIOD_DAYS).map(p=>`<button data-a="dur" data-id="${p}" aria-pressed="${S.dur===p}">${p}</button>`).join('')}</div>
 ${S.d.investments.length?S.d.investments.map(i=>{const P=C.principal(i),pr=C.expectedProfit(i,S.dur);return`<div class="card"><h3>${esc(i.name)} · ${i.risk} risk</h3>
 <div>Invested ${money(P)} · Expected profit (${S.dur.toLowerCase()}) <b class="grn">▲ ${money(pr)}</b> · Total value ${money(P+pr)}</div>
 <small>${i.rate}% a year, ${i.rtype} · ${i.start} → ${i.maturity} · Received so far: ${money(i.actual)} (expected by now ${money(C.profit(P,i.rate,i.rtype,Math.max(0,C.daysBetween(i.start,today()))/365))})</small>
 ${(i.moves||[]).map(m=>`<br><small>${m.date} ${m.type} ${money(m.amount)}</small>`).join('')}
 <div class="row"><button class="primary" data-a="topup" data-id="${i.id}">Add top-up</button><button data-a="withdraw" data-id="${i.id}">Add withdrawal</button><button class="ghost" data-a="addinv_" data-id="${i.id}">Edit investment</button><button class="danger" data-a="delinv" data-id="${i.id}">Delete investment</button></div></div>`}).join(''):empty('No investments yet. Tap + to add one.')}`}
function money_(){const net=C.monthlyNet(S.d.txns),m=today().slice(0,7),by={};S.d.txns.filter(t=>t.type==='expense'&&t.date.startsWith(m)).forEach(t=>by[t.cat]=(by[t.cat]||0)+t.amount);const tot=sum(Object.values(by),x=>x);
 return`<div class="card"><h2>Accounts</h2>${S.d.accounts.map(a=>`<div class="row"><span style="flex:1">${esc(a.name)} (${a.kind})</span><b>${money(a.balance)}</b><button class="danger" data-a="delacc" data-id="${a.id}">Delete account</button></div>`).join('')||empty('Add a cash, bank or mobile money account.')}<div class="row"><button data-a="addacc">Add account</button></div></div>
 <div class="card"><h2>Expected savings</h2><div class="seg">${['Week','Month','Year'].map(p=>`<button data-a="sp" data-id="${p}" aria-pressed="${S.sp===p}">1 ${p.toLowerCase()}</button>`).join('')}</div><div class="big ${net<0?'red':'grn'}">${money(C.projectSavings(net,S.sp))}</div><small>Based on recurring monthly income minus recurring expenses.</small></div>
 <div class="card"><h2>Budgets this month</h2>${budgetUse().map(b=>`<div>${b.id}: ${money(b.spent)} of ${money(b.limit)} ${b.pct>=100?'⛔ Over limit':b.pct>=80?'⚠ Almost at limit':''}${bar(b.pct,b.pct>=100?'bad':b.pct>=80?'warn':'')}</div>`).join('')||empty('Set a limit per category to get warnings.')}<div class="row"><button data-a="addbud">Set budget</button></div></div>
 <div class="card"><h2>Savings goals</h2>${S.d.goals.map(g=>`<div><b>${esc(g.name)}</b> ${money(g.saved)} of ${money(g.target)} by ${g.date}${bar(g.saved/g.target*100)}<small>Needs ${money(C.monthlyNeeded(g,today()))} a month</small><div class="row"><button data-a="addsave" data-id="${g.id}">Add savings</button><button class="danger" data-a="delgoal" data-id="${g.id}">Delete goal</button></div></div>`).join('')||empty('What are you saving for?')}<div class="row"><button data-a="addgoal">Add goal</button></div></div>
 <div class="card"><h2>Spending this month</h2>${Object.entries(by).sort((x,y)=>y[1]-x[1]).map(([c,v])=>`<div>${c}: <b>${money(v)}</b> (${Math.round(v/tot*100)}%)${bar(v/tot*100)}</div>`).join('')||empty('No expenses this month yet.')}</div>
 <div class="card"><h2>Recent income and expenses</h2>${S.d.txns.slice(-8).reverse().map(t=>`<div class="row"><span style="flex:1">${t.date} ${t.cat}${t.recurring?' (monthly)':''}</span><b class="${t.type==='income'?'grn':'red'}">${t.type==='income'?'▲ +':'▼ −'}${money(t.amount)}</b><button class="ghost" data-a="addtx" data-id="${t.id}">Edit transaction</button><button class="danger" data-a="deltx" data-id="${t.id}">Delete</button></div>`).join('')||empty('Tap + to add income or an expense.')}</div>`}
function settings(){const s=S.set,off=!navigator.onLine;
 return`<div class="card"><h2>Preferences</h2><label>Currency<input id="cur" value="${esc(s.currency)}"></label>
 <label>Default duration<select id="ddur">${Object.keys(C.PERIOD_DAYS).map(p=>`<option${p===s.dur?' selected':''}>${p}</option>`).join('')}</select></label>
 <label>Theme<select id="theme">${['auto','light','dark'].map(p=>`<option${p===s.theme?' selected':''}>${p}</option>`).join('')}</select></label>
 <label><input type="checkbox" id="sample" style="display:inline;width:auto;min-height:0" ${s.sample?'checked':''}> Show sample data</label></div>
 <div class="card"><h2>PIN lock</h2><small>Asked once when you open the app, not on every refresh. If you forget it, the only way back in is clearing the app's data, so keep a backup. A PIN hides your data from other people using this device; it does not encrypt it.</small>
 <div class="row">${s.pin?'<button data-a="changepin">Change PIN</button><button class="danger" data-a="removepin">Remove PIN</button>':'<button class="primary" data-a="setpin">Set PIN</button>'}</div></div>
 <div class="card"><h2>Backup</h2><small>${s.lastBackup?'Last backup: '+s.lastBackup.slice(0,10):'No backup yet'} · Includes attachments.</small><div class="row"><button class="primary" data-a="backup">Download backup</button><button data-a="restore">Restore from file</button></div><input type="file" id="file" accept=".json" hidden></div>
 <div class="card"><h2>Firebase (optional)</h2><label>Firebase config<textarea id="fbcfg" rows="4" style="width:100%">${esc(s.fb)}</textarea><small>Paste the firebaseConfig block from the Firebase console, once.</small></label>
 <div class="row"><button data-a="fbsave">Save config</button></div>
 <p>${s.fbEmail?'✔ Signed in as '+esc(s.fbEmail):'Not signed in'}</p><div class="row">${s.fbEmail?'<button data-a="fbout">Sign out</button>':`<button class="primary" data-a="fbsign" ${off||!s.fb?'disabled':''}>Sign in</button><button data-a="fbnew" ${off||!s.fb?'disabled':''}>Create account</button><button class="ghost" data-a="fbreset" ${off||!s.fb?'disabled':''}>Forgot password</button>`}</div>
 <div class="row"><button data-a="fbup" ${off||!s.fb||!s.fbEmail?'disabled':''}>Upload to Firebase</button><button data-a="fbdown" ${off||!s.fb||!s.fbEmail?'disabled':''}>Restore from Firebase</button></div>${off?'<small>You are offline. Connect to the internet to use Firebase.</small>':!s.fbEmail?'<small>Sign in to upload or restore. Use the same account on every device.</small>':''}</div>`}
const VIEWS={home,debts,invest,money:money_,settings},TABS={home:'🏠 Home',debts:'🤝 Debts',invest:'📈 Invest',money:'💰 Money',settings:'⚙ Settings'};
function render(){document.documentElement.dataset.theme=S.set.theme==='auto'?'':S.set.theme;
 $('#title').textContent=TABS[S.tab].slice(2);$('#view').innerHTML=VIEWS[S.tab]();$('#fab').hidden=S.tab==='settings'||S.tab==='home'&&false;
 $('#tabs').innerHTML=Object.entries(TABS).map(([k,v])=>`<button data-a="tab" data-id="${k}" ${k===S.tab?'aria-current="page"':''}>${v}</button>`).join('');
 const n=reminders().length;$('#bellN').textContent=n||'';$('#net').textContent=navigator.onLine?'● Online':'○ Offline'}
// ---------- actions ----------
const dateF=(l,v)=>({k:l.toLowerCase().replace(/\W/g,''),l,t:'date',v:v||today(),r:1});
const A={
 tab:id=>{S.tab=id;render()},dir:id=>{S.dir=id;render()},dur:id=>{S.dur=id;render()},sp:id=>{S.sp=id;render()},hist:id=>{S.open=S.open===id?null:id;render()},
 reminders:()=>{const r=reminders();const d=document.createElement('dialog');d.innerHTML=`<h2>Reminders</h2>${r.map(x=>`<p>${x.t}</p>`).join('')||empty('You are all caught up.')}<button class="primary">Close</button>`;document.body.append(d);d.showModal();d.querySelector('button').onclick=()=>{d.close();d.remove()}},
 fab:()=>({home:A.addtx,money:A.addtx,debts:A.adddebt,invest:A.addinv})[S.tab]?.(),
 adddebt:id=>{const e=typeof id==='string'?getOne('debts',id):null;return form(e?'Edit debt':S.dir==='owe'?'I borrowed money':'I lent money',[{k:'person',l:'Person',r:1,v:e?.person},{k:'amount',l:'Amount',t:'number',r:1,v:e?.amount},{k:'borrowed',l:'Date borrowed',t:'date',v:e?.borrowed||today(),r:1},{k:'due',l:'Due date',t:'date',r:1,v:e?.due},{k:'note',l:'Purpose / note',v:e?.note},
  {k:'plan',l:'Repayment plan',t:'select',o:['Lump sum','Weekly','Monthly'],v:e?.plan},{k:'inst',l:'Installment amount',t:'number',h:'Only for weekly or monthly plans.',v:e?.inst},{k:'next',l:'Next installment date',t:'date',v:e?.next},{k:'remind',l:'Remind me (days before due)',t:'number',v:e?.remind??3}],
  async v=>{if(v.due<v.borrowed)return'Due date cannot be before the borrowed date.';if(v.plan!=='Lump sum'&&(!v.inst||!v.next))return'Enter the installment amount and next date.';
   if(e&&v.amount<C.paidTotal(e))return`Amount cannot be less than the ${money(C.paidTotal(e))} already paid.`;
   await put('debts',{id:e?.id||uid(),dir:e?.dir||S.dir,...v,payments:e?.payments||[]});toast(`Debt with ${v.person} ${e?'updated':'saved'}.`)},e?'Save debt':'Add debt')},
 pay:id=>payForm(getOne('debts',id)),
 editpay:(id,x)=>payForm(getOne('debts',id),x),
 delpay:async(id,x)=>{const d=getOne('debts',id),p=d.payments.find(q=>q.id===x),old=structuredClone(d);d.payments=d.payments.filter(q=>q.id!==x);await put('debts',d);render();toast('Payment deleted.',async()=>{await put('debts',old);render()})},
 full:async id=>{const d=getOne('debts',id),r=C.remaining(d);d.payments.push({id:uid(),amount:r,date:today(),method:'Cash',note:d.dir==='owe'?'Marked as paid':'Marked as received'});await put('debts',d);render();toast(`${d.person}: ${money(r)} ${d.dir==='owe'?'paid':'received'}. Remaining: ${money(0)}`)},
 attach:id=>{S.att=id;$('#attfile').click()},
 viewatt:id=>{const f=getOne('files',id);window.open(URL.createObjectURL(f.blob),'_blank')},
 delatt:async id=>{const f=getOne('files',id);await DB.del('files',id);await refresh('files');render();toast('Agreement removed.',async()=>{await put('files',f);render()})},
 person:id=>{S.person=id||null;render()},
 deldebt:id=>remove('debts',getOne('debts',id),'Debt'),
 addinv:()=>A.addinv_(),
 addinv_:id=>{const e=typeof id==='string'?getOne('investments',id):null;return form(e?'Edit investment':'New investment',[{k:'name',l:'Name or place',r:1,v:e?.name},{k:'amount',l:'Amount invested (first deposit)',t:'number',r:1,v:e?.amount},{k:'start',l:'Start date',t:'date',v:e?.start||today(),r:1},{k:'maturity',l:'Maturity date',t:'date',r:1,v:e?.maturity},{k:'rate',l:'Expected return % per year',t:'number',r:1,v:e?.rate},
  {k:'rtype',l:'Return type',t:'select',o:['simple','compound'],v:e?.rtype,h:'Simple: profit is the same every year. Compound: profit is added to your money and earns profit too.'},{k:'risk',l:'Risk level',t:'select',o:['low','medium','high'],v:e?.risk},{k:'actual',l:'Return received so far',t:'number',v:e?.actual}],
  async v=>{if(v.maturity<v.start)return'Maturity date cannot be before the start date.';await put('investments',{id:e?.id||uid(),...v,moves:e?.moves||[]});toast(`${v.name} ${e?'updated':'saved'}.`)},e?'Save investment':'Add investment')},
 topup:id=>move(id,'top-up'),withdraw:id=>move(id,'withdrawal'),delinv:id=>remove('investments',getOne('investments',id),'Investment'),
 addtx:id=>{const e=typeof id==='string'?getOne('txns',id):null,oa=e&&getOne('accounts',e.acc),eff=(t,x)=>t==='income'?x:-x;
 if(!S.d.accounts.length)return toast('Add an account first (Money tab).');
 form(e?'Edit transaction':'Income or expense',[{k:'type',l:'Type',t:'select',o:['expense','income'],v:e?.type},{k:'amount',l:'Amount',t:'number',r:1,v:e?.amount},{k:'cat',l:'Category',t:'select',o:CATS,v:e?.cat},{k:'acc',l:'Account',t:'select',o:S.d.accounts.map(a=>a.name),v:oa?.name},dateF('Date',e?.date),
  {k:'rec',l:'Repeats',t:'select',o:['One-off','Every month'],v:e?.recurring?'Every month':'One-off',h:'Every month: added to your account automatically each month on this day.'}],
 async v=>{const a=S.d.accounts.find(a=>a.name===v.acc),base=a.balance-(oa&&oa.id===a.id?eff(e.type,e.amount):0);
  if(v.type==='expense'&&v.amount>base)return`Not enough in ${a.name} (${money(base)}).`;
  if(oa&&oa.id!==a.id){oa.balance-=eff(e.type,e.amount);await put('accounts',oa)}
  a.balance=base+eff(v.type,v.amount);await put('accounts',a);
  await put('txns',{id:e?.id||uid(),type:v.type,amount:v.amount,cat:v.cat,date:v.date,recurring:v.rec!=='One-off',acc:a.id,posted:v.date.slice(0,7)});
  const b=budgetUse().find(b=>b.id===v.cat);toast(`${v.type==='income'?'Income':'Expense'} of ${money(v.amount)} ${e?'updated':'saved'}. ${a.name}: ${money(a.balance)}`);if(b&&b.pct>=80)toast(`⚠ ${b.id} budget is at ${Math.round(b.pct)}%.`)},e?'Save transaction':'Add transaction')},
 deltx:async id=>{const t=getOne('txns',id),a=getOne('accounts',t.acc),eff=t.type==='income'?t.amount:-t.amount;if(a){a.balance-=eff;await put('accounts',a)}
  await DB.del('txns',id);await refresh('txns');render();toast('Transaction deleted.',async()=>{if(a){a.balance+=eff;await put('accounts',a)}await put('txns',t);render()})},
 fbreset:()=>form('Reset password',[{k:'email',l:'Email',t:'email',r:1,v:S.set.fbEmail}],async v=>{try{await B.resetPassword(S.set.fb,v.email);toast('Reset email sent to '+v.email+'. Check your inbox.')}catch(e){return B.friendly(e)}},'Send reset email'),
 addacc:()=>form('New account',[{k:'name',l:'Name',r:1},{k:'kind',l:'Type',t:'select',o:['cash','bank','mobile money']},{k:'balance',l:'Current balance',t:'number',r:1}],async v=>{await put('accounts',{id:uid(),...v});toast(v.name+' saved.')},'Add account'),
 delacc:id=>remove('accounts',getOne('accounts',id),'Account'),
 addbud:()=>form('Monthly budget',[{k:'id',l:'Category',t:'select',o:CATS},{k:'limit',l:'Limit',t:'number',r:1}],async v=>{await put('budgets',v);toast(`Budget for ${v.id} set to ${money(v.limit)}.`)},'Set budget'),
 addgoal:()=>form('New goal',[{k:'name',l:'Goal',r:1},{k:'target',l:'Target amount',t:'number',r:1},{k:'date',l:'Target date',t:'date',r:1},{k:'saved',l:'Saved so far',t:'number'}],async v=>{if(v.date<=today())return'Target date must be in the future.';await put('goals',{id:uid(),...v});toast(v.name+' goal saved.')},'Add goal'),
 addsave:id=>form('Add savings',[{k:'a',l:'Amount',t:'number',r:1}],async v=>{const g=getOne('goals',id);g.saved+=v.a;await put('goals',g);toast(`${money(v.a)} added to ${g.name}.`)},'Add savings'),
 delgoal:id=>remove('goals',getOne('goals',id),'Goal'),
 backup:async()=>{const o=await B.exportAll();B.download(o);S.set.lastBackup=o.date;await put('settings',S.set);render();toast('Backup downloaded.')},
 restore:()=>$('#file').click(),
 fbsave:async()=>{try{B.parseConfig($('#fbcfg').value)}catch{return toast('That config could not be read. Paste the firebaseConfig block from Firebase.')}S.set.fb=$('#fbcfg').value;await put('settings',S.set);render();toast('Firebase config saved.')},
 fbsign:()=>acct(false),fbnew:()=>acct(true),
 fbout:async()=>{try{await B.signOut(S.set.fb)}catch{}delete S.set.fbEmail;await put('settings',S.set);render();toast('Signed out.')},
 fbup:async()=>{toast('Uploading…');try{const k=await B.upload(S.set.fb);toast(k?`Uploaded. ${k} attachment${k>1?'s':''} too large for Firebase (keep them in a JSON backup).`:'Uploaded to Firebase.')}catch(e){toast('Upload failed: '+B.friendly(e))}},
 fbdown:async()=>{toast('Downloading…');try{confirmRestore(await B.download_fb(S.set.fb))}catch(e){toast('Restore failed: '+B.friendly(e))}}};
const hashPin=async(pin,salt)=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(salt+pin)))].map(b=>b.toString(16).padStart(2,'0')).join('');
const goodPin=async p=>(await hashPin(p,S.set.pin.salt))===S.set.pin.hash;
async function savePin(v){if(!/^\d{4,8}$/.test(v.pin))return'PIN must be 4 to 8 digits.';if(v.pin!==v.again)return'The two PINs do not match.';
 const salt=uid()+uid();S.set.pin={salt,hash:await hashPin(v.pin,salt)};await put('settings',S.set);sessionStorage.setItem('unlocked','1');toast('PIN saved. It will be asked the next time you open the app.')}
const curF={k:'cur',l:'Current PIN',t:'password',r:1},newF=[{k:'pin',l:'New PIN (4 to 8 digits)',t:'password',r:1},{k:'again',l:'Type the new PIN again',t:'password',r:1}];
Object.assign(A,{setpin:()=>form('Set PIN',newF,savePin,'Set PIN'),
 changepin:()=>form('Change PIN',[curF,...newF],async v=>await goodPin(v.cur)?savePin(v):'Current PIN is wrong.','Change PIN'),
 removepin:()=>form('Remove PIN',[curF],async v=>{if(!await goodPin(v.cur))return'Current PIN is wrong.';delete S.set.pin;await put('settings',S.set);toast('PIN removed.')},'Remove PIN')});
/** Lock screen: shown only when no "unlocked" flag exists for this session (first open), so refreshes skip it. */
function lock(){return new Promise(res=>{if(!S.set.pin||sessionStorage.getItem('unlocked'))return res();
 const d=document.createElement('dialog');d.innerHTML='<form><h2>Enter PIN</h2><label>PIN<input id="pinin" type="password" inputmode="numeric" autocomplete="off" maxlength="8"></label><p class="err" role="alert"></p><button class="primary">Unlock</button></form>';
 d.addEventListener('cancel',e=>e.preventDefault());document.body.append(d);d.showModal();let bad=0,until=0;const err=d.querySelector('.err'),inp=d.querySelector('#pinin');
 d.querySelector('form').onsubmit=async e=>{e.preventDefault();if(Date.now()<until)return err.textContent='Too many tries. Wait a moment.';
  if(await goodPin(inp.value)){sessionStorage.setItem('unlocked','1');d.close();d.remove();res()}
  else{inp.value='';if(++bad>=5){bad=0;until=Date.now()+3e4;err.textContent='Too many tries. Wait 30 seconds.'}else err.textContent='Wrong PIN. Try again.'}}})}
const acct=create=>form(create?'Create account':'Sign in',[{k:'email',l:'Email',t:'email',r:1,v:S.set.fbEmail},{k:'pw',l:'Password',t:'secret',r:1,h:create?'At least 6 characters. Use a password you only use for this app.':''}],
 async v=>{try{S.set.fbEmail=await B.signIn(S.set.fb,v.email,v.pw,create);await put('settings',S.set);toast('Signed in as '+S.set.fbEmail+'.')}catch(e){return B.friendly(e)}},create?'Create account':'Sign in');
/** Photos are resized to max 1400px JPEG so they fit in Firebase and backups. PDFs are kept as they are. */
const shrink=f=>f.type.startsWith('image/')?new Promise(res=>{const i=new Image();i.onload=()=>{const k=Math.min(1,1400/Math.max(i.width,i.height)),c=document.createElement('canvas');c.width=i.width*k;c.height=i.height*k;c.getContext('2d').drawImage(i,0,0,c.width,c.height);c.toBlob(x=>res(x||f),'image/jpeg',.7)};i.onerror=()=>res(f);i.src=URL.createObjectURL(f)}):Promise.resolve(f);
/** Recurring items: each month whose day has arrived adds a copy to the account (the original stays as the template). */
async function postRecurring(){let n=0;const nm=m=>{let[y,o]=m.split('-').map(Number);if(++o>12){o=1;y++}return y+'-'+String(o).padStart(2,'0')};
 for(const t of S.d.txns.filter(t=>t.recurring&&t.acc)){const a=getOne('accounts',t.acc);if(!a)continue;let m=t.posted||t.date.slice(0,7);const dd=String(Math.min(+t.date.slice(8),28)).padStart(2,'0');
  for(let next=nm(m);next+'-'+dd<=today();next=nm(next)){a.balance+=t.type==='income'?t.amount:-t.amount;await DB.put('txns',{id:uid(),type:t.type,amount:t.amount,cat:t.cat,date:next+'-'+dd,recurring:false,acc:t.acc,from:t.id});m=next;n++}
  if(m!==t.posted){t.posted=m;await DB.put('txns',t)}await DB.put('accounts',a)}
 if(n){await refresh('txns');await refresh('accounts')}return n}
function payForm(d,pid){const p=d.payments.find(x=>x.id===pid);
 form(pid?'Edit payment':'Add payment',[{k:'amount',l:'Amount',t:'number',r:1,v:p?.amount},dateF('Date',p?.date),{k:'method',l:'Method',t:'select',o:['Cash','Bank','Mobile money'],v:p?.method},{k:'note',l:'Note',v:p?.note}],async v=>{
  const others=sum(d.payments.filter(x=>x.id!==pid),x=>x.amount),room=d.amount-others;if(v.amount>room)return`That is more than the remaining ${money(room)}.`;
  if(p)Object.assign(p,v);else d.payments.push({id:uid(),...v});await put('debts',d);toast(`Payment of ${money(v.amount)} saved. Remaining: ${money(C.remaining(d))}`)},pid?'Save payment':'Add payment')}
function move(id,type){const i=getOne('investments',id);form(type==='top-up'?'Add top-up':'Add withdrawal',[{k:'amount',l:'Amount',t:'number',r:1},dateF('Date')],async v=>{
 if(type==='withdrawal'&&v.amount>C.principal(i))return'You cannot withdraw more than the invested amount.';i.moves.push({type,...v});await put('investments',i);toast(`${type==='top-up'?'Top-up':'Withdrawal'} of ${money(v.amount)} saved.`)},type==='top-up'?'Add top-up':'Add withdrawal')}
function confirmRestore(o){const d=document.createElement('dialog');d.innerHTML=`<h2>Replace all data?</h2><p>This backup (${o.date.slice(0,10)}) contains: ${B.summary(o)}.</p><p class="err">Your current data will be replaced.</p><div class="row"><button class="primary">Restore backup</button><button class="ghost">Cancel</button></div>`;
 document.body.append(d);d.showModal();const [ok,no]=d.querySelectorAll('button');no.onclick=()=>{d.close();d.remove()};
 ok.onclick=async()=>{ok.textContent='Restoring…';ok.disabled=true;await B.restore(o);await load();d.close();d.remove();render();toast('Backup restored.')}}
// ---------- sample data ----------
const D=n=>new Date(Date.now()+n*864e5).toISOString().slice(0,10);
async function sample(on){const stores=['debts','investments','accounts','txns','budgets','goals'];
 if(!on){for(const s of stores)for(const x of S.d[s].filter(x=>String(x.id).startsWith('s_')))await DB.del(s,x.id)}
 else{const P=[['debts',{id:'s_1',dir:'owe',person:'Amina',amount:200000,borrowed:D(-30),due:D(-3),note:'School fees',plan:'Lump sum',inst:0,next:'',remind:3,payments:[{id:'p1',amount:50000,date:D(-10),method:'Cash',note:''}]}],
  ['debts',{id:'s_2',dir:'owed',person:'Joel',amount:120000,borrowed:D(-20),due:D(5),note:'Shop stock',plan:'Monthly',inst:40000,next:D(5),remind:7,payments:[]}],
  ['investments',{id:'s_3',name:'Village SACCO',amount:500000,start:D(-90),maturity:D(10),rate:12,rtype:'compound',risk:'low',actual:0,moves:[]}],
  ['accounts',{id:'s_4',name:'Wallet',kind:'cash',balance:80000}],['accounts',{id:'s_5',name:'MoMo',kind:'mobile money',balance:300000}],
  ['txns',{id:'s_6',type:'income',amount:600000,cat:'Salary',date:D(-5),recurring:true}],['txns',{id:'s_7',type:'expense',amount:150000,cat:'Rent',date:D(-4),recurring:true}],['txns',{id:'s_8',type:'expense',amount:90000,cat:'Food',date:D(-2),recurring:false}],
  ['budgets',{id:'Food',limit:100000}],['goals',{id:'s_9',name:'Laptop',target:900000,saved:200000,date:D(180)}]];
  for(const[s,o]of P)await DB.put(s,o)}
 await load()}
async function load(){for(const s of DB.STORES)await refresh(s);const m=await DB.get('settings','main');if(m)Object.assign(S.set,m);S.dur=S.set.dur}
// ---------- wiring ----------
document.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(b)A[b.dataset.a]?.(b.dataset.id,b.dataset.x)});
document.addEventListener('change',async e=>{const i=e.target,m={cur:['currency'],ddur:['dur'],theme:['theme']}[i.id];
 if(m){S.set[m[0]]=i.value.trim()||S.set[m[0]];if(i.id==='ddur')S.dur=i.value;await put('settings',S.set);render();toast('Settings saved.')}
 if(i.id==='sample'){S.set.sample=i.checked;await put('settings',S.set);await sample(i.checked);render();toast(i.checked?'Sample data added.':'Sample data removed.')}
 if(i.id==='sort'||i.id==='filt'){S[i.id]=i.value;render()}
 if(i.id==='attfile'&&i.files[0]){const f=i.files[0];if(f.size>8e6){toast('That file is over 8 MB. Choose a smaller photo or PDF.')}else{await put('files',{id:S.att,name:f.name,blob:await shrink(f)});render();toast('Agreement attached.')}i.value=''}
 if(i.id==='file'&&i.files[0]){try{confirmRestore(await B.readFile(i.files[0]))}catch(err){toast(err.message)}i.value=''}});
addEventListener('online',render);addEventListener('offline',render);
(async()=>{await load();await lock();const posted=await postRecurring();render();if(posted)toast(`${posted} recurring item${posted>1?'s':''} added to your accounts.`);if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js');
 const r=reminders();if(r.length){toast(`${r.length} reminder${r.length>1?'s':''}: ${r[0].t}`);
  if('Notification'in window){if(Notification.permission==='default')Notification.requestPermission();if(Notification.permission==='granted')new Notification('My Money',{body:r[0].t})}}})();
