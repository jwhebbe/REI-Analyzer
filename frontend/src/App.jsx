import { useState, useMemo, useEffect, useRef, useCallback } from "react";

/* ═══════════════════════════════════════════════════════
   REI ANALYZER PLATFORM
   Institutional-grade investment analysis
   ═══════════════════════════════════════════════════════ */

// ── FINANCIAL ENGINE ────────────────────────────────────
function calcMort(p,r,y){if(p<=0||r<=0||y<=0)return 0;const R=r/100/12,n=y*12;return(p*R*(1+R)**n)/((1+R)**n-1)}
function calcLB(p,r,y,m){if(p<=0||r<=0)return 0;const R=r/100/12,n=y*12;if(m>=n)return 0;const pmt=calcMort(p,r,y);return p*(1+R)**m-pmt*((1+R)**m-1)/R}
function calcIRR(c,g=0.1){let r=g;for(let i=0;i<200;i++){let n=0,d=0;for(let t=0;t<c.length;t++){n+=c[t]/(1+r)**t;d-=t*c[t]/(1+r)**(t+1)}if(Math.abs(d)<1e-12)break;const nr=r-n/d;if(Math.abs(nr-r)<1e-8)return nr;r=nr}return r}

function getMetrics(p, eo) {
  const pp=p.purchasePrice||0,dp=pp*(p.downPaymentPct/100),loan=pp-dp,cashIn=dp+(p.closingCosts||0);
  const mort=calcMort(loan,p.interestRate,p.loanTerm),gross=p.monthlyRent||0;
  const eff=gross*(1-(p.vacancyPct||0)/100),mgmt=eff*((p.mgmtFeePct||0)/100);
  const o=eo||{};
  const repairs=o.repairs!==undefined?o.repairs:(p.repairs||0);
  const insurance=o.insurance!==undefined?o.insurance:(p.insurance||0);
  const propertyTax=o.property_tax!==undefined?o.property_tax:(p.propertyTax||0);
  const otherExp=o.other!==undefined?o.other:(p.otherExpenses||0);
  const tracked=(o.utilities||0)+(o.hoa||0)+(o.capex||0)+(o.landscaping||0)+(o.legal||0)+(o.accounting||0);
  const exp=repairs+insurance+propertyTax+mgmt+otherExp+tracked;
  const mcf=eff-exp-mort,acf=mcf*12,noi=(eff-exp)*12;
  const coc=cashIn>0?(acf/cashIn)*100:0,cap=pp>0?(noi/pp)*100:0;
  const h=p.irrHorizon||10,ar=(p.appreciationPct||0)/100,rg=(p.rentGrowthPct||0)/100;
  const fv=pp*(1+ar)**h,lb=calcLB(loan,p.interestRate,p.loanTerm,h*12),np=fv-lb-fv*0.06;
  const cfs=[-cashIn];for(let y=1;y<=h;y++){const r2=eff*(1+rg)**(y-1);const c=(r2-exp)*12-mort*12;cfs.push(y===h?c+np:c)}
  const irr=cfs.length>1?calcIRR(cfs)*100:0,sp=cashIn*1.105**h-cashIn;
  return{dp,loan,cashIn,mort,gross,eff,mgmt,repairs,insurance,propertyTax,otherExp,tracked,exp,mcf,acf,noi,coc,cap,irr,fv,lb,np,sp,h};
}

function getDealMetrics(d){
  const pp=d.offerPrice||0,dp=pp*(d.downPaymentPct/100),loan=pp-dp,cashIn=dp+(d.closingCosts||0)+(d.rehabBudget||0);
  const mort=calcMort(loan,d.interestRate,d.loanTerm);
  const eff=(d.grossRent||0)*(1-(d.vacancyPct||0)/100)+(d.otherIncome||0);
  const mgmt=eff*((d.mgmtFeePct||0)/100);
  const exp=(d.propertyTax||0)+(d.insurance||0)+(d.repairs||0)+mgmt+(d.hoa||0)+(d.otherExpenses||0);
  const mcf=eff-exp-mort,acf=mcf*12,noi=(eff-exp)*12;
  const coc=cashIn>0?(acf/cashIn)*100:0,cap=pp>0?(noi/pp)*100:0;
  const dscr=mort>0?(eff-exp)/mort:0;
  const hold=d.holdPeriod||5,rg=(d.rentGrowthPct||0)/100;
  const tNoi=noi*(1+rg)**hold;
  const exitVal=d.exitCapRate>0?tNoi/(d.exitCapRate/100):pp*(1+(d.appreciationPct||0)/100)**hold;
  const lb=calcLB(loan,d.interestRate,d.loanTerm,hold*12),np=exitVal-lb-exitVal*0.06;
  const cfs=[-cashIn];for(let y=1;y<=hold;y++){const r=eff*(1+rg)**(y-1);const c=(r-exp)*12-mort*12;cfs.push(y===hold?c+np:c)}
  const irr=calcIRR(cfs)*100;
  const beRent=exp+mort,cushion=eff-beRent;
  const maxVac=d.grossRent>0?((d.grossRent-beRent+(d.otherIncome||0))/d.grossRent)*100:0;
  const disc=d.askingPrice>0?((d.askingPrice-d.offerPrice)/d.askingPrice)*100:0;
  const cocMet=coc>=(d.minCoC||0),irrMet=irr>=(d.minIRR||0),capMet=cap>=(d.minCapRate||0);
  const score=[cocMet,irrMet,capMet].filter(Boolean).length;
  const verdict=score===3?"Deal Looks Strong":score>=2?"Deal Has Merit":"Deal Misses Targets";
  const yearly=[];for(let y=1;y<=hold;y++){const r=eff*(1+rg)**(y-1);yearly.push({year:y,noi:Math.round((r-exp)*12),cf:Math.round((r-exp)*12-mort*12)})}
  return{dp,loan,cashIn,mort,eff,mgmt,exp,mcf,acf,noi,coc,cap,irr,dscr,exitVal,lb,np,beRent,cushion,maxVac,disc,projEq:exitVal-lb,totalRet:np+acf*hold-cashIn,cocMet,irrMet,capMet,score,verdict,yearly,hold};
}

const fmt=n=>"$"+Math.round(n||0).toLocaleString();
const pct=n=>(n||0).toFixed(1)+"%";
const pos=v=>v>=0;
const STATES=["AL","AK","AZ","AR","CA","CO","CT","DE","FL","GA","HI","ID","IL","IN","IA","KS","KY","LA","ME","MD","MA","MI","MN","MS","MO","MT","NE","NV","NH","NJ","NM","NY","NC","ND","OH","OK","OR","PA","RI","SC","SD","TN","TX","UT","VT","VA","WA","WV","WI","WY"];

const EXPENSE_CATEGORIES = [
  {key:"repairs",label:"Repairs",icon:"🔧",color:"#e07a5f"},
  {key:"insurance",label:"Insurance",icon:"🛡️",color:"#6b9bd2"},
  {key:"property_tax",label:"Tax",icon:"🏛️",color:"#daa65a"},
  {key:"utilities",label:"Utilities",icon:"💡",color:"#e2994b"},
  {key:"hoa",label:"HOA",icon:"🏘️",color:"#9b7ed8"},
  {key:"management",label:"Mgmt",icon:"👔",color:"#5cb88a"},
  {key:"capex",label:"CapEx",icon:"🏗️",color:"#d46b6b"},
  {key:"landscaping",label:"Landscape",icon:"🌿",color:"#5aad73"},
  {key:"legal",label:"Legal",icon:"⚖️",color:"#8899b4"},
  {key:"accounting",label:"Accounting",icon:"📊",color:"#50b5a0"},
  {key:"other",label:"Other",icon:"📋",color:"#7a8ba6"},
];
const catMap=Object.fromEntries(EXPENSE_CATEGORIES.map(c=>[c.key,c]));

// ── DESIGN SYSTEM ───────────────────────────────────────
const CSS = `
@import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&display=swap');
@font-face { font-family: 'Satoshi'; src: url('https://api.fontshare.com/v2/css?f[]=satoshi@400,500,600,700,800,900&display=swap'); }
@import url('https://api.fontshare.com/v2/css?f[]=satoshi@400,500,600,700,800,900&display=swap');

:root {
  --bg:        #06090f;
  --bg-1:      #0b1018;
  --bg-2:      #111822;
  --bg-3:      #17202e;
  --bg-hover:  #1b2536;
  --border:    rgba(255,255,255,0.06);
  --border-2:  rgba(255,255,255,0.10);
  --text:      #dfe6f0;
  --text-2:    #94a3b8;
  --text-3:    #5c6e87;
  --accent:    #d4a95a;
  --accent-2:  #a8843e;
  --accent-bg: rgba(212,169,90,0.08);
  --green:     #4ade80;
  --green-bg:  rgba(74,222,128,0.08);
  --red:       #f87171;
  --red-bg:    rgba(248,113,113,0.08);
  --blue:      #60a5fa;
  --blue-bg:   rgba(96,165,250,0.08);
  --r:   10px;
  --r-s: 6px;
  --r-l: 14px;
  --font: 'Satoshi', -apple-system, sans-serif;
  --mono: 'IBM Plex Mono', monospace;
}

*, *::before, *::after { margin:0; padding:0; box-sizing:border-box; }
html, body, #root { height:100%; }
body { font-family:var(--font); background:var(--bg); color:var(--text); -webkit-font-smoothing:antialiased; font-size:14px; line-height:1.5; }
input,select,button,textarea { font-family:var(--font); }
::selection { background:var(--accent); color:var(--bg); }

@keyframes enter { from{opacity:0;transform:translateY(12px)} to{opacity:1;transform:translateY(0)} }
@keyframes slideR { from{opacity:0;transform:translateX(24px)} to{opacity:1;transform:translateX(0)} }
@keyframes scaleIn { from{opacity:0;transform:scale(0.96)} to{opacity:1;transform:scale(1)} }
.anim-enter { animation:enter .45s cubic-bezier(.22,1,.36,1) both; }
.anim-slide { animation:slideR .4s cubic-bezier(.22,1,.36,1) both; }
.anim-scale { animation:scaleIn .3s cubic-bezier(.22,1,.36,1) both; }

input[type="number"]::-webkit-inner-spin-button,
input[type="number"]::-webkit-outer-spin-button { -webkit-appearance:none; }
input[type="number"] { -moz-appearance:textfield; }

/* ─ Buttons ─ */
.btn { display:inline-flex; align-items:center; justify-content:center; gap:6px; font-weight:600; border:none; cursor:pointer; transition:all .15s ease; }
.btn-gold { background:var(--accent); color:var(--bg); padding:11px 28px; border-radius:var(--r); font-size:14px; letter-spacing:.1px; }
.btn-gold:hover { background:#e0b564; box-shadow:0 2px 12px rgba(212,169,90,.25); }
.btn-gold:disabled { opacity:.35; cursor:default; box-shadow:none; }
.btn-outline { background:transparent; color:var(--text-2); border:1px solid var(--border-2); padding:10px 22px; border-radius:var(--r); font-size:13px; }
.btn-outline:hover { border-color:var(--accent-2); color:var(--accent); }
.btn-sm { padding:7px 14px; font-size:12px; border-radius:var(--r-s); }
.btn-red { background:var(--red-bg); color:var(--red); border:1px solid rgba(248,113,113,.15); padding:6px 12px; border-radius:var(--r-s); font-size:12px; }

/* ─ Inputs ─ */
.field { width:100%; padding:11px 14px; background:var(--bg-1); border:1px solid var(--border-2); border-radius:var(--r-s); color:var(--text); font-size:14px; transition:border .15s,box-shadow .15s; outline:none; }
.field:focus { border-color:rgba(212,169,90,.5); box-shadow:0 0 0 3px rgba(212,169,90,.08); }
.field::placeholder { color:var(--text-3); }
.field-lg { font-size:22px; padding:16px 18px; }
select.field { appearance:none; background-image:url("data:image/svg+xml,%3Csvg width='10' height='6' viewBox='0 0 10 6' fill='none' xmlns='http://www.w3.org/2000/svg'%3E%3Cpath d='M1 1l4 4 4-4' stroke='%235c6e87' stroke-width='1.5' stroke-linecap='round'/%3E%3C/svg%3E"); background-repeat:no-repeat; background-position:right 14px center; }

/* ─ Cards ─ */
.card { background:var(--bg-2); border:1px solid var(--border); border-radius:var(--r-l); padding:24px; }
.card-flush { background:var(--bg-2); border:1px solid var(--border); border-radius:var(--r-l); overflow:hidden; }
.section-label { font-size:11px; font-weight:700; color:var(--text-3); text-transform:uppercase; letter-spacing:1.2px; margin-bottom:14px; }

/* ─ KPIs ─ */
.kpi { background:var(--bg-3); border:1px solid var(--border); border-radius:var(--r); padding:18px 16px; text-align:center; }
.kpi-num { font-size:22px; font-weight:700; font-family:var(--mono); line-height:1.2; }
.kpi-sub { font-size:10px; font-weight:600; color:var(--text-3); text-transform:uppercase; letter-spacing:1px; margin-top:5px; }

/* ─ Tables ─ */
.tbl { width:100%; border-collapse:collapse; }
.tbl th { padding:9px 14px; text-align:left; font-size:10px; font-weight:700; color:var(--text-3); text-transform:uppercase; letter-spacing:.8px; border-bottom:1px solid var(--border-2); background:var(--bg-3); }
.tbl td { padding:9px 14px; font-size:13px; font-family:var(--mono); font-weight:400; border-bottom:1px solid var(--border); color:var(--text-2); }
.tbl td:first-child { font-family:var(--font); color:var(--text); font-weight:500; }
.tbl tr:last-child td { border-bottom:none; }

/* ─ Progress ─ */
.progress { height:2px; background:var(--border-2); border-radius:1px; overflow:hidden; }
.progress-bar { height:100%; background:var(--accent); border-radius:1px; transition:width .5s cubic-bezier(.22,1,.36,1); }

/* ─ Drop zone ─ */
.dropzone { border:1.5px dashed var(--border-2); border-radius:var(--r); padding:28px; text-align:center; cursor:pointer; transition:all .15s; }
.dropzone:hover,.dropzone.over { border-color:var(--accent-2); background:var(--accent-bg); }

/* ─ Expense row ─ */
.exp-row { display:flex; align-items:center; gap:12px; padding:12px 16px; border-bottom:1px solid var(--border); transition:background .1s; }
.exp-row:hover { background:var(--bg-hover); }
.exp-row:last-child { border-bottom:none; }

/* ─ Responsive ─ */
@media(max-width:768px) {
  .rsp { grid-template-columns:1fr !important; }
  .kpi-grid { grid-template-columns:1fr 1fr !important; }
  .dash-grid { grid-template-columns:1fr !important; }
}
`;

// ── NAV ─────────────────────────────────────────────────
function Nav({page,onNav,user,onLogout}){
  const initials = (user?.full_name||"").split(" ").map(w=>w[0]).join("").slice(0,2).toUpperCase();
  return (
    <nav style={{position:"sticky",top:0,zIndex:100,background:"rgba(6,9,15,0.88)",backdropFilter:"blur(24px) saturate(160%)",borderBottom:"1px solid var(--border)",height:60,padding:"0 28px",display:"flex",alignItems:"center",gap:6}}>
      <div onClick={()=>onNav("home")} style={{cursor:"pointer",display:"flex",alignItems:"center",gap:10,marginRight:40}}>
        <div style={{width:30,height:30,borderRadius:8,background:"var(--accent)",display:"flex",alignItems:"center",justifyContent:"center",fontWeight:900,fontSize:14,color:"var(--bg)"}}>R</div>
        <span style={{fontWeight:800,fontSize:17,letterSpacing:"-.4px",color:"var(--text)"}}>REI Analyzer</span>
        <span style={{fontSize:10,fontWeight:600,color:"var(--text-3)",background:"var(--bg-3)",padding:"2px 7px",borderRadius:4,marginLeft:2}}>PRO</span>
      </div>
      {[["home","Dashboard"],["portfolio","Portfolio"],["deal","Underwriter"]].map(([k,l])=>(
        <button key={k} onClick={()=>onNav(k)} className="btn" style={{
          background:page===k?"var(--accent-bg)":"transparent",
          color:page===k?"var(--accent)":"var(--text-3)",
          border:page===k?"1px solid rgba(212,169,90,.15)":"1px solid transparent",
          padding:"7px 18px",borderRadius:8,fontSize:13,fontWeight:600,
        }}>{l}</button>
      ))}
      <div style={{marginLeft:"auto",display:"flex",alignItems:"center",gap:14}}>
        <span style={{fontSize:12,color:"var(--text-3)",fontWeight:500}}>{user?.full_name}</span>
        <div style={{width:32,height:32,borderRadius:8,background:"var(--bg-3)",border:"1px solid var(--border-2)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:12,fontWeight:700,color:"var(--text-2)"}}>{initials}</div>
        <button onClick={onLogout} className="btn btn-sm" style={{background:"var(--red-bg)",color:"var(--red)",border:"1px solid rgba(248,113,113,.1)",fontSize:11}}>Sign Out</button>
      </div>
    </nav>
  );
}

// ── AUTH ─────────────────────────────────────────────────
function AuthPage({onAuth}){
  const[mode,setMode]=useState("login");const[email,setEmail]=useState("");const[pw,setPw]=useState("");
  const[name,setName]=useState("");const[co,setCo]=useState("");const[err,setErr]=useState("");const[ld,setLd]=useState(false);
  function demo(){const u={id:"demo",email:"demo@rei.com",full_name:"Demo User",company:"REI Capital",is_active:true};localStorage.setItem("rei_user",JSON.stringify(u));localStorage.setItem("rei_token","demo");onAuth(u)}
  function sub(e){e.preventDefault();setErr("");setLd(true);demo();setLd(false)}
  const lbl={fontSize:11,fontWeight:600,color:"var(--text-3)",textTransform:"uppercase",letterSpacing:"1px",marginBottom:5,display:"block"};
  return (
    <div style={{minHeight:"100vh",display:"flex",alignItems:"center",justifyContent:"center",padding:24,background:"radial-gradient(ellipse at 25% 15%,rgba(212,169,90,.03),transparent 50%),var(--bg)"}}>
      <div className="anim-scale" style={{width:"100%",maxWidth:400,zIndex:1}}>
        <div style={{textAlign:"center",marginBottom:44}}>
          <div style={{width:48,height:48,background:"var(--accent)",borderRadius:12,display:"inline-flex",alignItems:"center",justifyContent:"center",fontSize:22,fontWeight:900,color:"var(--bg)",marginBottom:20,boxShadow:"0 4px 20px rgba(212,169,90,.15)"}}>R</div>
          <h1 style={{fontSize:26,fontWeight:800,letterSpacing:"-.5px"}}>REI Analyzer</h1>
          <p style={{color:"var(--text-3)",fontSize:13,marginTop:5}}>Institutional-grade investment analysis</p>
        </div>
        <div className="card" style={{padding:28}}>
          <div style={{display:"flex",background:"var(--bg-1)",borderRadius:8,padding:2,marginBottom:24,border:"1px solid var(--border)"}}>
            {["login","register"].map(m=><button key={m} onClick={()=>{setMode(m);setErr("")}} className="btn" style={{flex:1,padding:"9px 0",background:mode===m?"var(--bg-3)":"transparent",color:mode===m?"var(--text)":"var(--text-3)",borderRadius:7,fontSize:13,fontWeight:600}}>{m==="login"?"Sign In":"Register"}</button>)}
          </div>
          <form onSubmit={sub}>
            {mode==="register"&&<><label style={lbl}>Full Name</label><input className="field" value={name} onChange={e=>setName(e.target.value)} placeholder="John Doe" required style={{marginBottom:14}}/></>}
            <label style={lbl}>Email</label>
            <input className="field" type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@email.com" required style={{marginBottom:14}}/>
            <label style={lbl}>Password</label>
            <input className="field" type="password" value={pw} onChange={e=>setPw(e.target.value)} placeholder="Min 8 characters" required minLength={8} style={{marginBottom:22}}/>
            {err&&<div style={{background:"var(--red-bg)",border:"1px solid rgba(248,113,113,.15)",color:"var(--red)",padding:"9px 12px",borderRadius:6,fontSize:12,marginBottom:14}}>{err}</div>}
            <button className="btn btn-gold" type="submit" disabled={ld} style={{width:"100%"}}>{ld?"...":mode==="login"?"Sign In":"Create Account"}</button>
          </form>
          <div style={{textAlign:"center",marginTop:16,paddingTop:14,borderTop:"1px solid var(--border)"}}><button onClick={demo} className="btn" style={{background:"none",color:"var(--text-3)",fontSize:12,padding:4}}>Try demo without backend →</button></div>
        </div>
      </div>
    </div>
  );
}

// ── WIZARD ──────────────────────────────────────────────
const STEPS=[{k:"name",l:"Property Name",s:"Give this property a memorable name",t:"text",ph:"e.g. Oak Street Duplex",d:""},{k:"purchasePrice",l:"Purchase Price",s:"Total acquisition cost",t:"$",ph:"250000",d:250000},{k:"downPaymentPct",l:"Down Payment",s:"Percentage you're putting down",t:"%",ph:"20",d:20},{k:"closingCosts",l:"Closing Costs",s:"Estimated closing costs",t:"$",ph:"5000",d:5000},{k:"interestRate",l:"Interest Rate",s:"Annual mortgage rate",t:"%",ph:"6.5",d:6.5},{k:"loanTerm",l:"Loan Term",s:"Mortgage length in years",t:"yr",ph:"30",d:30},{k:"monthlyRent",l:"Monthly Rent",s:"Expected gross monthly income",t:"$",ph:"2000",d:2000},{k:"vacancyPct",l:"Vacancy Rate",s:"Expected annual vacancy",t:"%",ph:"5",d:5},{k:"rentGrowthPct",l:"Rent Growth",s:"Expected annual rent increase",t:"%",ph:"2",d:2},{k:"repairs",l:"Repairs",s:"Monthly maintenance budget",t:"$",ph:"100",d:100},{k:"insurance",l:"Insurance",s:"Monthly insurance",t:"$",ph:"120",d:120},{k:"propertyTax",l:"Property Tax",s:"Monthly property tax",t:"$",ph:"250",d:250},{k:"mgmtFeePct",l:"Management Fee",s:"Management percentage",t:"%",ph:"8",d:8},{k:"otherExpenses",l:"Other Expenses",s:"Other monthly costs",t:"$",ph:"50",d:50},{k:"appreciationPct",l:"Appreciation",s:"Expected annual appreciation",t:"%",ph:"3",d:3},{k:"irrHorizon",l:"Hold Period",s:"Investment horizon in years",t:"yr",ph:"10",d:10},{k:"address",l:"Address",s:"Street address (optional)",t:"text",ph:"123 Oak St",d:"",opt:1},{k:"city",l:"City",s:"City",t:"text",ph:"Minneapolis",d:"",opt:1},{k:"state",l:"State",s:"State",t:"state",d:"",opt:1},{k:"zip",l:"ZIP",s:"ZIP code",t:"text",ph:"55401",d:"",opt:1}];

function Wizard({onDone,onCancel}){
  const[step,setStep]=useState(0);
  const[data,setData]=useState(()=>{const d={};STEPS.forEach(s=>{d[s.k]=s.d});return d});
  const ref=useRef();const cur=STEPS[step];
  useEffect(()=>{setTimeout(()=>ref.current?.focus(),80)},[step]);
  const next=()=>step<STEPS.length-1?setStep(step+1):onDone(data);
  const back=()=>step>0&&setStep(step-1);
  const pfx=cur.t==="$"?"$":null; const sfx=cur.t==="%"?"%":cur.t==="yr"?"years":null;
  return (
    <div style={{minHeight:"100vh",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",padding:24,background:"var(--bg)"}}>
      <div style={{width:"100%",maxWidth:460}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:28}}>
          <span style={{fontSize:11,fontWeight:700,color:"var(--accent)",fontFamily:"var(--mono)",letterSpacing:"1px"}}>STEP {step+1}/{STEPS.length}</span>
          <button onClick={onCancel} className="btn" style={{background:"none",color:"var(--text-3)",fontSize:12}}>Cancel</button>
        </div>
        <div className="progress" style={{marginBottom:48}}><div className="progress-bar" style={{width:`${((step+1)/STEPS.length)*100}%`}}/></div>
        <div key={step} className="anim-slide" style={{marginBottom:40}}>
          <h2 style={{fontSize:30,fontWeight:800,letterSpacing:"-.4px",marginBottom:6,lineHeight:1.2}}>{cur.l}</h2>
          <p style={{color:"var(--text-3)",fontSize:14,marginBottom:28}}>{cur.s}</p>
          {cur.t==="state"?
            <select ref={ref} className="field field-lg" value={data[cur.k]||""} onChange={e=>setData({...data,[cur.k]:e.target.value})} onKeyDown={e=>e.key==="Enter"&&next()}>
              <option value="">Select...</option>{STATES.map(s=><option key={s} value={s}>{s}</option>)}
            </select>
          :<div style={{position:"relative"}}>
            {pfx&&<span style={{position:"absolute",left:18,top:"50%",transform:"translateY(-50%)",fontSize:20,color:"var(--text-3)",fontWeight:500,pointerEvents:"none"}}>{pfx}</span>}
            <input ref={ref} className="field field-lg" type={cur.t==="text"?"text":"number"} value={data[cur.k]}
              onChange={e=>setData({...data,[cur.k]:cur.t==="text"?e.target.value:e.target.value===""?"":Number(e.target.value)})}
              onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();next()}}} placeholder={cur.ph}
              style={{paddingLeft:pfx?40:18,paddingRight:sfx?56:18}}/>
            {sfx&&<span style={{position:"absolute",right:18,top:"50%",transform:"translateY(-50%)",fontSize:15,color:"var(--text-3)",fontWeight:500,pointerEvents:"none"}}>{sfx}</span>}
          </div>}
        </div>
        <div style={{display:"flex",gap:10}}>
          {step>0&&<button className="btn btn-outline" onClick={back}>← Back</button>}
          <button className="btn btn-gold" onClick={next} style={{flex:1}}>{step===STEPS.length-1?"Complete":"Continue →"}</button>
        </div>
        {cur.opt&&<button onClick={next} className="btn" style={{display:"block",margin:"14px auto 0",background:"none",color:"var(--text-3)",fontSize:12}}>Skip</button>}
      </div>
    </div>
  );
}

// ── SUMMARY CARD ────────────────────────────────────────
function Summary({data,onGo,onEdit,onDrop}){
  const m=getMetrics(data);
  return (
    <div style={{minHeight:"100vh",display:"flex",alignItems:"center",justifyContent:"center",padding:24,background:"var(--bg)"}}>
      <div className="anim-scale" style={{width:"100%",maxWidth:480}}>
        <div style={{textAlign:"center",marginBottom:24}}>
          <div style={{width:44,height:44,background:"var(--green-bg)",border:"1px solid rgba(74,222,128,.15)",borderRadius:50,display:"inline-flex",alignItems:"center",justifyContent:"center",fontSize:20,marginBottom:14}}>✓</div>
          <h2 style={{fontSize:24,fontWeight:800}}>Property Ready</h2>
          <p style={{color:"var(--text-3)",fontSize:13,marginTop:4}}>Review your inputs before analysis</p>
        </div>
        <div className="card" style={{marginBottom:18}}>
          <div style={{marginBottom:16}}><h3 style={{fontSize:17,fontWeight:700}}>{data.name||"Unnamed"}</h3>{data.address&&<p style={{color:"var(--text-3)",fontSize:12,marginTop:2}}>{data.address}, {data.city} {data.state} {data.zip}</p>}</div>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,marginBottom:18}}>
            <div className="kpi"><div className="kpi-num" style={{color:pos(m.mcf)?"var(--green)":"var(--red)"}}>{fmt(m.mcf)}</div><div className="kpi-sub">Monthly CF</div></div>
            <div className="kpi"><div className="kpi-num" style={{color:pos(m.coc)?"var(--green)":"var(--red)"}}>{pct(m.coc)}</div><div className="kpi-sub">Cash-on-Cash</div></div>
            <div className="kpi"><div className="kpi-num" style={{color:"var(--blue)"}}>{pct(m.irr)}</div><div className="kpi-sub">IRR</div></div>
            <div className="kpi"><div className="kpi-num" style={{color:"var(--accent)"}}>{pct(m.cap)}</div><div className="kpi-sub">Cap Rate</div></div>
          </div>
          <div style={{background:"var(--bg-1)",borderRadius:8,padding:"12px 14px",border:"1px solid var(--border)"}}>
            {[["Purchase",fmt(data.purchasePrice)],[`Down (${data.downPaymentPct}%)`,fmt(m.dp)],["Rent",fmt(data.monthlyRent)],["Mortgage","-"+fmt(m.mort)]].map(([l,v],i)=>(
              <div key={l} style={{display:"flex",justifyContent:"space-between",fontSize:13,padding:"4px 0",borderBottom:i<3?"1px solid var(--border)":"none"}}>
                <span style={{color:"var(--text-3)"}}>{l}</span>
                <span style={{fontFamily:"var(--mono)",fontWeight:500,color:l==="Mortgage"?"var(--red)":"var(--text)"}}>{v}</span>
              </div>
            ))}
          </div>
        </div>
        <div style={{display:"flex",gap:10}}><button className="btn btn-outline" onClick={onEdit}>← Edit</button><button className="btn btn-gold" onClick={onGo} style={{flex:1}}>Analyze →</button></div>
        <button onClick={onDrop} className="btn" style={{display:"block",margin:"12px auto 0",background:"none",color:"var(--text-3)",fontSize:12}}>Discard</button>
      </div>
    </div>
  );
}

// ── EXPENSE TRACKER ─────────────────────────────────────
function Expenses({expenses,onAdd,onDel}){
  const[show,setShow]=useState(false);const[amt,setAmt]=useState("");const[cat,setCat]=useState("repairs");const[desc,setDesc]=useState("");const[vnd,setVnd]=useState("");const[dt,setDt]=useState(new Date().toISOString().split("T")[0]);
  const[dragOver,setDragOver]=useState(false);const[uploading,setUploading]=useState(false);const[result,setResult]=useState(null);const fileRef=useRef();

  const totals=useMemo(()=>{const t={};let tot=0;EXPENSE_CATEGORIES.forEach(c=>{t[c.key]=0});(expenses||[]).forEach(e=>{t[e.category]=(t[e.category]||0)+e.amount;tot+=e.amount});const mos=new Set((expenses||[]).map(e=>e.date?.slice(0,7)));return{...t,_tot:tot,_avg:tot/Math.max(mos.size,1)}},[expenses]);

  function add(){if(!amt||Number(amt)<=0)return;onAdd({id:Date.now().toString(),amount:Number(amt),category:cat,description:desc,vendor:vnd,date:new Date(dt).toISOString(),receipt_filename:"",ai_extracted:false});setAmt("");setDesc("");setVnd("");setShow(false)}

  async function processFile(file){
    setUploading(true);setResult(null);
    try{
      const b64=await new Promise((r,j)=>{const rd=new FileReader();rd.onload=()=>r(rd.result.split(",")[1]);rd.onerror=j;rd.readAsDataURL(file)});
      const resp=await fetch("https://api.anthropic.com/v1/messages",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({model:"claude-sonnet-4-20250514",max_tokens:500,messages:[{role:"user",content:[{type:"image",source:{type:"base64",media_type:file.type||"image/jpeg",data:b64}},{type:"text",text:'Extract from this receipt. Return ONLY JSON: {"amount":number,"category":"repairs|insurance|property_tax|utilities|hoa|management|capex|landscaping|legal|accounting|other","description":"brief","vendor":"name","date":"YYYY-MM-DD"}'}]}]})});
      if(resp.ok){const d=await resp.json();const t=d.content?.[0]?.text||"";const p=JSON.parse(t.replace(/```json\n?/g,"").replace(/```/g,"").trim());
        setResult({id:Date.now().toString(),amount:p.amount||0,category:EXPENSE_CATEGORIES.some(c=>c.key===p.category)?p.category:"other",description:p.description||file.name,vendor:p.vendor||"",date:p.date?new Date(p.date).toISOString():new Date().toISOString(),receipt_filename:file.name,ai_extracted:true});setUploading(false);return}
    }catch(e){console.log("AI fallback",e)}
    setResult({id:Date.now().toString(),amount:0,category:"other",description:file.name.replace(/\.[^.]+$/,""),vendor:"",date:new Date().toISOString(),receipt_filename:file.name,ai_extracted:false});setUploading(false);
  }
  function confirmUpload(){if(result&&result.amount>0){onAdd(result);setResult(null)}}

  return (
    <div className="card" style={{marginBottom:16}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:14}}>
        <div className="section-label" style={{marginBottom:0}}>Expense Tracker</div>
        <div style={{display:"flex",gap:6}}>
          <button className="btn btn-sm" onClick={()=>fileRef.current?.click()} style={{background:"var(--blue-bg)",color:"var(--blue)",border:"1px solid rgba(96,165,250,.12)"}}>Upload Receipt</button>
          <button className="btn btn-sm" onClick={()=>setShow(!show)} style={{background:"var(--accent-bg)",color:"var(--accent)",border:"1px solid rgba(212,169,90,.12)"}}>{show?"Cancel":"+ Add"}</button>
        </div>
        <input ref={fileRef} type="file" accept="image/*,.pdf" style={{display:"none"}} onChange={e=>{if(e.target.files?.[0])processFile(e.target.files[0])}}/>
      </div>

      {(expenses||[]).length>0&&<div style={{marginBottom:14}}>
        <div style={{display:"flex",justifyContent:"space-between",marginBottom:6}}>
          <span style={{fontSize:11,color:"var(--text-3)"}}>Total: <strong style={{color:"var(--text)",fontFamily:"var(--mono)"}}>{fmt(totals._tot)}</strong></span>
          <span style={{fontSize:11,color:"var(--text-3)"}}>Monthly avg: <strong style={{color:"var(--accent)",fontFamily:"var(--mono)"}}>{fmt(totals._avg)}</strong></span>
        </div>
        <div style={{height:4,borderRadius:2,overflow:"hidden",display:"flex",background:"var(--bg-1)"}}>
          {EXPENSE_CATEGORIES.filter(c=>totals[c.key]>0).map(c=><div key={c.key} title={`${c.label}: ${fmt(totals[c.key])}`} style={{width:`${(totals[c.key]/totals._tot)*100}%`,background:c.color,transition:"width .3s"}}/>)}
        </div>
        <div style={{display:"flex",flexWrap:"wrap",gap:4,marginTop:8}}>
          {EXPENSE_CATEGORIES.filter(c=>totals[c.key]>0).map(c=><span key={c.key} style={{fontSize:10,fontWeight:600,color:c.color,background:`${c.color}12`,padding:"2px 8px",borderRadius:10,fontFamily:"var(--mono)"}}>{c.icon} {fmt(totals[c.key])}</span>)}
        </div>
      </div>}

      <div className={`dropzone ${dragOver?"over":""}`} onDragOver={e=>{e.preventDefault();setDragOver(true)}} onDragLeave={()=>setDragOver(false)} onDrop={e=>{e.preventDefault();setDragOver(false);if(e.dataTransfer?.files?.[0])processFile(e.dataTransfer.files[0])}} onClick={()=>fileRef.current?.click()} style={{marginBottom:(show||result)?14:0,padding:uploading?"18px":"22px 28px"}}>
        {uploading?<div><p style={{color:"var(--accent)",fontSize:12,fontWeight:600}}>Scanning receipt...</p></div>
        :<div><p style={{color:"var(--text-3)",fontSize:12}}>Drop receipt here or <span style={{color:"var(--accent)",fontWeight:600}}>browse</span></p><p style={{color:"var(--text-3)",fontSize:10,marginTop:3}}>AI extracts amount, vendor & category</p></div>}
      </div>

      {result&&<div className="anim-scale" style={{background:"var(--bg-3)",border:"1px solid var(--border-2)",borderRadius:10,padding:18,marginBottom:14}}>
        <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:12}}>
          {result.ai_extracted?<span style={{fontSize:11,fontWeight:600,color:"var(--green)",background:"var(--green-bg)",padding:"2px 8px",borderRadius:4}}>AI Extracted</span>:<span style={{fontSize:11,fontWeight:600,color:"var(--accent)",background:"var(--accent-bg)",padding:"2px 8px",borderRadius:4}}>Manual Entry</span>}
          <span style={{fontSize:11,color:"var(--text-3)",marginLeft:"auto"}}>📎 {result.receipt_filename}</span>
        </div>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
          <div><label style={{fontSize:10,fontWeight:600,color:"var(--text-3)",textTransform:"uppercase",letterSpacing:".7px",marginBottom:3,display:"block"}}>Amount</label><input className="field" type="number" value={result.amount} onChange={e=>setResult({...result,amount:Number(e.target.value)})}/></div>
          <div><label style={{fontSize:10,fontWeight:600,color:"var(--text-3)",textTransform:"uppercase",letterSpacing:".7px",marginBottom:3,display:"block"}}>Category</label><select className="field" value={result.category} onChange={e=>setResult({...result,category:e.target.value})}>{EXPENSE_CATEGORIES.map(c=><option key={c.key} value={c.key}>{c.icon} {c.label}</option>)}</select></div>
          <div><label style={{fontSize:10,fontWeight:600,color:"var(--text-3)",textTransform:"uppercase",letterSpacing:".7px",marginBottom:3,display:"block"}}>Vendor</label><input className="field" type="text" value={result.vendor} onChange={e=>setResult({...result,vendor:e.target.value})}/></div>
          <div><label style={{fontSize:10,fontWeight:600,color:"var(--text-3)",textTransform:"uppercase",letterSpacing:".7px",marginBottom:3,display:"block"}}>Date</label><input className="field" type="date" value={(result.date||"").split("T")[0]} onChange={e=>setResult({...result,date:new Date(e.target.value).toISOString()})}/></div>
        </div>
        <div style={{display:"flex",gap:8,marginTop:10}}>
          <button className="btn btn-gold btn-sm" onClick={confirmUpload} disabled={!result.amount} style={{flex:1}}>Confirm</button>
          <button className="btn btn-outline btn-sm" onClick={()=>setResult(null)}>Discard</button>
        </div>
      </div>}

      {show&&<div className="anim-scale" style={{background:"var(--bg-3)",borderRadius:10,padding:18,marginBottom:14,border:"1px solid var(--border-2)"}}>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:8}}>
          <div><label style={{fontSize:10,fontWeight:600,color:"var(--text-3)",textTransform:"uppercase",letterSpacing:".7px",marginBottom:3,display:"block"}}>Amount ($)</label><input className="field" type="number" value={amt} onChange={e=>setAmt(e.target.value)} placeholder="0.00"/></div>
          <div><label style={{fontSize:10,fontWeight:600,color:"var(--text-3)",textTransform:"uppercase",letterSpacing:".7px",marginBottom:3,display:"block"}}>Category</label><select className="field" value={cat} onChange={e=>setCat(e.target.value)}>{EXPENSE_CATEGORIES.map(c=><option key={c.key} value={c.key}>{c.icon} {c.label}</option>)}</select></div>
          <div><label style={{fontSize:10,fontWeight:600,color:"var(--text-3)",textTransform:"uppercase",letterSpacing:".7px",marginBottom:3,display:"block"}}>Description</label><input className="field" type="text" value={desc} onChange={e=>setDesc(e.target.value)} placeholder="Brief note"/></div>
          <div><label style={{fontSize:10,fontWeight:600,color:"var(--text-3)",textTransform:"uppercase",letterSpacing:".7px",marginBottom:3,display:"block"}}>Date</label><input className="field" type="date" value={dt} onChange={e=>setDt(e.target.value)}/></div>
        </div>
        <button className="btn btn-gold btn-sm" onClick={add} style={{width:"100%"}}>Add Expense</button>
      </div>}

      {(expenses||[]).length>0&&<div style={{maxHeight:280,overflowY:"auto",borderRadius:8,border:"1px solid var(--border)"}}>
        {(expenses||[]).sort((a,b)=>new Date(b.date)-new Date(a.date)).map(e=>{const c=catMap[e.category]||catMap.other;return(
          <div key={e.id} className="exp-row">
            <div style={{width:32,height:32,borderRadius:7,background:`${c.color}12`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:14,flexShrink:0}}>{c.icon}</div>
            <div style={{flex:1,minWidth:0}}><div style={{fontSize:12,fontWeight:600,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{e.description||c.label}</div><div style={{fontSize:10,color:"var(--text-3)"}}>{e.vendor?e.vendor+" · ":""}{new Date(e.date).toLocaleDateString()}{e.ai_extracted?" · 🤖":""}</div></div>
            <div style={{fontFamily:"var(--mono)",fontWeight:600,color:"var(--red)",fontSize:13,flexShrink:0}}>-{fmt(e.amount)}</div>
            <button onClick={()=>onDel(e.id)} className="btn" style={{background:"none",color:"var(--text-3)",fontSize:12,padding:2,flexShrink:0}}>✕</button>
          </div>
        )})}
      </div>}
      {(expenses||[]).length===0&&!show&&!result&&<p style={{textAlign:"center",color:"var(--text-3)",fontSize:12,padding:"6px 0"}}>No expenses tracked yet</p>}
    </div>
  );
}

// ── SVG CHART ───────────────────────────────────────────
function Chart({property,eo}){
  const m=getMetrics(property,eo);const rg=(property.rentGrowthPct||0)/100,ar=(property.appreciationPct||0)/100;
  const pts=[];for(let y=0;y<=Math.min(m.h,10);y++){const r=m.eff*(1+rg)**y;const cf=(r-m.exp)*12-m.mort*12;const v=property.purchasePrice*(1+ar)**y;const lb=calcLB(m.loan,property.interestRate,property.loanTerm,y*12);pts.push({y,cf,eq:v-lb})}
  const W=540,H=170,P=44;const maxC=Math.max(...pts.map(d=>d.cf),1),minC=Math.min(...pts.map(d=>d.cf),0),maxE=Math.max(...pts.map(d=>d.eq/10),1);const maxV=Math.max(maxC,maxE),minV=Math.min(minC,0),range=maxV-minV||1;
  const x=i=>P+(i/Math.max(pts.length-1,1))*(W-P*2);const yy=v=>H-P-((v-minV)/range)*(H-P*2);
  const cfL=pts.map((d,i)=>`${i===0?"M":"L"}${x(i)},${yy(d.cf)}`).join(" ");const eqL=pts.map((d,i)=>`${i===0?"M":"L"}${x(i)},${yy(d.eq/10)}`).join(" ");
  return <svg viewBox={`0 0 ${W} ${H}`} style={{width:"100%",display:"block"}}>
    <defs><linearGradient id="gf" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--green)" stopOpacity=".1"/><stop offset="100%" stopColor="var(--green)" stopOpacity="0"/></linearGradient></defs>
    {[.25,.5,.75].map(f=><line key={f} x1={P} y1={P+f*(H-P*2)} x2={W-P} y2={P+f*(H-P*2)} stroke="var(--border)" strokeWidth={.5}/>)}
    {pts.map((d,i)=><text key={i} x={x(i)} y={H-P+14} textAnchor="middle" fontSize={9} fill="var(--text-3)" fontFamily="var(--mono)">Y{d.y}</text>)}
    <path d={cfL+` L${x(pts.length-1)},${H-P} L${P},${H-P} Z`} fill="url(#gf)"/>
    <path d={cfL} fill="none" stroke="var(--green)" strokeWidth={1.5}/>
    <path d={eqL} fill="none" stroke="var(--blue)" strokeWidth={1.5} strokeDasharray="4,3" opacity=".7"/>
    {pts.map((d,i)=><circle key={`c${i}`} cx={x(i)} cy={yy(d.cf)} r={2.5} fill="var(--green)"/>)}
    {pts.map((d,i)=><circle key={`e${i}`} cx={x(i)} cy={yy(d.eq/10)} r={2} fill="var(--blue)" opacity=".7"/>)}
    <rect x={W-P-135} y={6} width={130} height={28} rx={5} fill="var(--bg-3)" stroke="var(--border)"/>
    <line x1={W-P-126} y1={15} x2={W-P-108} y2={15} stroke="var(--green)" strokeWidth={1.5}/><text x={W-P-104} y={18} fontSize={8} fill="var(--text-3)">Cashflow</text>
    <line x1={W-P-126} y1={27} x2={W-P-108} y2={27} stroke="var(--blue)" strokeWidth={1.5} strokeDasharray="4,3" opacity=".7"/><text x={W-P-104} y={30} fontSize={8} fill="var(--text-3)">Equity ÷ 10</text>
  </svg>;
}

// ── PROPERTY DASHBOARD ──────────────────────────────────
function Dashboard({property,onChange,onBack,expenses,onAddExp,onDelExp}){
  const eo=useMemo(()=>{if(!expenses||!expenses.length)return null;const mos=new Set(expenses.map(e=>e.date?.slice(0,7)));const n=Math.max(mos.size,1);const bc={};expenses.forEach(e=>{bc[e.category]=(bc[e.category]||0)+e.amount});const o={};Object.keys(bc).forEach(k=>{o[k]=Math.round(bc[k]/n*100)/100});return o},[expenses]);
  const m=getMetrics(property,eo);const up=(k,v)=>onChange({...property,[k]:v});const live=eo&&Object.keys(eo).length>0;
  function F({label,k,pfx,sfx}){return<div style={{marginBottom:9}}><label style={{fontSize:10,fontWeight:600,color:"var(--text-3)",textTransform:"uppercase",letterSpacing:".7px",marginBottom:3,display:"block"}}>{label}</label><div style={{position:"relative"}}>{pfx&&<span style={{position:"absolute",left:10,top:"50%",transform:"translateY(-50%)",fontSize:11,color:"var(--text-3)"}}>{pfx}</span>}<input className="field" type="number" value={property[k]} onChange={e=>up(k,e.target.value===""?"":Number(e.target.value))} style={{fontSize:13,padding:"8px 10px",paddingLeft:pfx?22:10,paddingRight:sfx?28:10}}/>{sfx&&<span style={{position:"absolute",right:10,top:"50%",transform:"translateY(-50%)",fontSize:10,color:"var(--text-3)"}}>{sfx}</span>}</div></div>}
  return (
    <div className="anim-enter" style={{maxWidth:1120,margin:"0 auto",padding:"28px 20px"}}>
      <div style={{display:"flex",alignItems:"center",gap:14,marginBottom:28}}>
        <button className="btn btn-outline btn-sm" onClick={onBack}>← Back</button>
        <div><h2 style={{fontSize:20,fontWeight:800,lineHeight:1.2}}>{property.name}</h2>{property.address&&<p style={{color:"var(--text-3)",fontSize:12}}>{property.address}, {property.city} {property.state}</p>}</div>
        {live&&<span style={{fontSize:10,fontWeight:600,color:"var(--green)",background:"var(--green-bg)",padding:"3px 9px",borderRadius:4,border:"1px solid rgba(74,222,128,.12)",marginLeft:8}}>Live Data</span>}
      </div>
      <div className="kpi-grid" style={{display:"grid",gridTemplateColumns:"repeat(5,1fr)",gap:10,marginBottom:24}}>
        <div className="kpi"><div className="kpi-num" style={{color:pos(m.mcf)?"var(--green)":"var(--red)"}}>{fmt(m.mcf)}</div><div className="kpi-sub">Monthly CF</div></div>
        <div className="kpi"><div className="kpi-num" style={{color:pos(m.acf)?"var(--green)":"var(--red)"}}>{fmt(m.acf)}</div><div className="kpi-sub">Annual CF</div></div>
        <div className="kpi"><div className="kpi-num" style={{color:pos(m.coc)?"var(--green)":"var(--red)"}}>{pct(m.coc)}</div><div className="kpi-sub">Cash-on-Cash</div></div>
        <div className="kpi"><div className="kpi-num" style={{color:"var(--blue)"}}>{pct(m.irr)}</div><div className="kpi-sub">IRR</div></div>
        <div className="kpi"><div className="kpi-num" style={{color:"var(--accent)"}}>{pct(m.cap)}</div><div className="kpi-sub">Cap Rate</div></div>
      </div>
      <div className="dash-grid" style={{display:"grid",gridTemplateColumns:"248px 1fr",gap:18}}>
        <div>
          <div className="card" style={{marginBottom:12,padding:20}}><div className="section-label">Purchase & Financing</div><F label="Purchase" k="purchasePrice" pfx="$"/><F label="Down Pmt" k="downPaymentPct" sfx="%"/><F label="Closing" k="closingCosts" pfx="$"/><F label="Rate" k="interestRate" sfx="%"/><F label="Term" k="loanTerm" sfx="yr"/></div>
          <div className="card" style={{marginBottom:12,padding:20}}><div className="section-label">Income</div><F label="Rent" k="monthlyRent" pfx="$"/><F label="Vacancy" k="vacancyPct" sfx="%"/><F label="Growth" k="rentGrowthPct" sfx="%"/></div>
          <div className="card" style={{marginBottom:12,padding:20}}><div className="section-label">Expenses {live&&<span style={{color:"var(--green)",fontSize:9,fontWeight:500,fontStyle:"italic",textTransform:"none",letterSpacing:0}}>(tracker active)</span>}</div><F label="Repairs" k="repairs" pfx="$"/><F label="Insurance" k="insurance" pfx="$"/><F label="Tax" k="propertyTax" pfx="$"/><F label="Mgmt" k="mgmtFeePct" sfx="%"/><F label="Other" k="otherExpenses" pfx="$"/></div>
          <div className="card" style={{padding:20}}><div className="section-label">Analysis</div><F label="Appreciation" k="appreciationPct" sfx="%"/><F label="Hold" k="irrHorizon" sfx="yr"/></div>
        </div>
        <div>
          <Expenses expenses={expenses} onAdd={onAddExp} onDel={onDelExp}/>
          <div className="rsp" style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12,marginBottom:12}}>
            <div className="card-flush"><div style={{padding:"16px 18px"}}><div className="section-label">Monthly Breakdown</div></div><table className="tbl"><tbody>
              {[["Gross Rent",m.gross,1],["Vacancy",-(m.gross-m.eff),-1],["Effective Rent",m.eff,1,1],["Repairs",-m.repairs,-1],["Insurance",-m.insurance,-1],["Tax",-m.propertyTax,-1],["Mgmt",-m.mgmt,-1],["Other",-m.otherExp,-1]].map(([l,v,s,b])=>
                <tr key={l}><td style={{fontWeight:b?600:400}}>{l}</td><td style={{textAlign:"right",color:s<0?"var(--red)":"var(--text-2)",fontWeight:b?600:400}}>{v<0?"-":""}{fmt(Math.abs(v))}</td></tr>
              )}
              {m.tracked>0&&<tr><td style={{color:"var(--blue)"}}>Tracked</td><td style={{textAlign:"right",color:"var(--red)"}}>-{fmt(m.tracked)}</td></tr>}
              <tr><td>Mortgage</td><td style={{textAlign:"right",color:"var(--red)"}}>-{fmt(m.mort)}</td></tr>
              <tr style={{background:"var(--bg-3)"}}><td style={{fontWeight:700,color:"var(--text)"}}>Net Cashflow</td><td style={{textAlign:"right",fontWeight:700,color:pos(m.mcf)?"var(--green)":"var(--red)"}}>{fmt(m.mcf)}</td></tr>
            </tbody></table></div>
            <div className="card-flush"><div style={{padding:"16px 18px"}}><div className="section-label">Investment Analysis</div></div><table className="tbl"><tbody>
              {[["Cash In",m.cashIn],["Loan",m.loan],["Mortgage",m.mort],["Annual NOI",m.noi]].map(([l,v])=><tr key={l}><td>{l}</td><td style={{textAlign:"right"}}>{fmt(v)}</td></tr>)}
              <tr><td style={{fontWeight:600}}>Sale ({m.h}yr)</td><td style={{textAlign:"right",fontWeight:600}}>{fmt(m.fv)}</td></tr>
              <tr><td>Payoff</td><td style={{textAlign:"right"}}>{fmt(m.lb)}</td></tr>
              <tr><td>Net Proceeds</td><td style={{textAlign:"right",color:pos(m.np)?"var(--green)":"var(--red)"}}>{fmt(m.np)}</td></tr>
              <tr style={{borderTop:"1px solid var(--border-2)"}}><td style={{color:"var(--text-3)"}}>S&P 500 ({m.h}yr)</td><td style={{textAlign:"right",color:"var(--text-3)"}}>{fmt(m.sp)}</td></tr>
            </tbody></table></div>
          </div>
          <div className="card" style={{marginBottom:12}}><div className="section-label">10-Year Projection</div><Chart property={property} eo={eo}/></div>
          <button className="btn btn-outline btn-sm" onClick={()=>{const rows=[["Income Statement",property.name],["","Monthly","Annual"],["Gross Rent",m.gross,m.gross*12],["Net CF",m.mcf,m.acf],[],["CoC",pct(m.coc)],["IRR",pct(m.irr)]];const csv=rows.map(r=>r.map(c=>`"${c}"`).join(",")).join("\n");const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv"}));a.download=`${property.name}.csv`;a.click()}}>Export CSV</button>
        </div>
      </div>
    </div>
  );
}

// ── HOME ────────────────────────────────────────────────
function Home({onNav,user}){
  return (
    <div style={{maxWidth:860,margin:"0 auto",padding:"56px 20px"}}>
      <div className="anim-enter" style={{marginBottom:48}}>
        <p style={{fontSize:12,fontWeight:600,color:"var(--accent)",textTransform:"uppercase",letterSpacing:"1.5px",marginBottom:8}}>Welcome back</p>
        <h1 style={{fontSize:36,fontWeight:800,letterSpacing:"-.6px",lineHeight:1.15}}>{user?.full_name?.split(" ")[0]}'s<br/><span style={{color:"var(--text-2)"}}>Investment Dashboard</span></h1>
      </div>
      <div className="rsp" style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:16}}>
        {[
          {k:"portfolio",icon:"📊",title:"Portfolio Analyzer",desc:"Track properties with real-time expense data and institutional metrics.",tags:["Receipt Upload","Expense Tracker","IRR","10yr Projections","CSV Export","Balance Sheet"],color:"var(--accent)",bg:"var(--accent-bg)",border:"rgba(212,169,90,.12)"},
          {k:"deal",icon:"🏠",title:"Deal Underwriter",desc:"Evaluate acquisitions against return hurdles and stress scenarios.",tags:["Verdicts","Hurdle Rates","Stress Test","YoY Projections","Exit Analysis","DSCR"],color:"var(--green)",bg:"var(--green-bg)",border:"rgba(74,222,128,.12)"},
        ].map(c=>(
          <div key={c.k} className="card anim-enter" onClick={()=>onNav(c.k)} style={{cursor:"pointer",padding:28,borderTop:`2px solid ${c.color}`,transition:"border-color .2s",animationDelay:c.k==="deal"?".08s":"0s"}}>
            <div style={{fontSize:28,marginBottom:14,width:46,height:46,background:c.bg,border:`1px solid ${c.border}`,borderRadius:10,display:"flex",alignItems:"center",justifyContent:"center"}}>{c.icon}</div>
            <h3 style={{fontSize:18,fontWeight:700,marginBottom:5}}>{c.title}</h3>
            <p style={{color:"var(--text-3)",fontSize:13,lineHeight:1.55,marginBottom:14}}>{c.desc}</p>
            <div style={{display:"flex",flexWrap:"wrap",gap:5}}>{c.tags.map(t=><span key={t} style={{fontSize:10,fontWeight:600,color:c.color,background:c.bg,padding:"3px 9px",borderRadius:12,border:`1px solid ${c.border}`}}>{t}</span>)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── PORTFOLIO ───────────────────────────────────────────
function Portfolio(){
  const[props,setProps]=useState(()=>{try{return JSON.parse(localStorage.getItem("rei_props"))||[]}catch{return[]}});
  const[exps,setExps]=useState(()=>{try{return JSON.parse(localStorage.getItem("rei_exps"))||{}}catch{return{}}});
  const[view,setView]=useState("list");const[wiz,setWiz]=useState(null);const[idx,setIdx]=useState(0);
  useEffect(()=>{try{localStorage.setItem("rei_props",JSON.stringify(props))}catch{}},[props]);
  useEffect(()=>{try{localStorage.setItem("rei_exps",JSON.stringify(exps))}catch{}},[exps]);

  if(view==="wizard")return<Wizard onDone={d=>{setWiz(d);setView("summary")}} onCancel={()=>setView("list")}/>;
  if(view==="summary"&&wiz)return<Summary data={wiz} onGo={()=>{const np={...wiz,id:Date.now()};setProps(p=>[...p,np]);setIdx(props.length);setWiz(null);setView("dash")}} onEdit={()=>setView("wizard")} onDrop={()=>{setWiz(null);setView("list")}}/>;
  if(view==="dash"&&props[idx]){const pid=props[idx].id;return<Dashboard property={props[idx]} onChange={p=>{const n=[...props];n[idx]=p;setProps(n)}} onBack={()=>setView("list")} expenses={exps[pid]||[]} onAddExp={e=>setExps(p=>({...p,[pid]:[...(p[pid]||[]),e]}))} onDelExp={eid=>setExps(p=>({...p,[pid]:(p[pid]||[]).filter(x=>x.id!==eid)}))}/>}

  return (
    <div className="anim-enter" style={{maxWidth:880,margin:"0 auto",padding:"28px 20px"}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:24}}>
        <h2 style={{fontSize:22,fontWeight:800}}>Properties</h2>
        <button className="btn btn-gold btn-sm" onClick={()=>setView("wizard")}>+ Add Property</button>
      </div>
      {props.length===0?<div style={{textAlign:"center",padding:"60px 0"}}><div style={{fontSize:40,marginBottom:14,opacity:.25}}>🏠</div><h3 style={{fontSize:16,fontWeight:700,marginBottom:6}}>No properties yet</h3><p style={{color:"var(--text-3)",fontSize:13,marginBottom:20}}>Add your first property to begin.</p><button className="btn btn-gold" onClick={()=>setView("wizard")}>+ Add Property</button></div>
      :<div style={{display:"grid",gap:8}}>
        {props.map((p,i)=>{const pm=getMetrics(p);const ec=(exps[p.id]||[]).length;return(
          <div key={p.id||i} className="card anim-enter" style={{display:"flex",alignItems:"center",gap:16,cursor:"pointer",padding:"16px 20px",animationDelay:`${i*.04}s`}} onClick={()=>{setIdx(i);setView("dash")}}>
            <div style={{width:42,height:42,background:"var(--accent-bg)",border:"1px solid rgba(212,169,90,.1)",borderRadius:10,display:"flex",alignItems:"center",justifyContent:"center",fontSize:18,flexShrink:0}}>🏠</div>
            <div style={{flex:1,minWidth:0}}>
              <div style={{fontSize:14,fontWeight:700}}>{p.name||`Property ${i+1}`}</div>
              <div style={{color:"var(--text-3)",fontSize:11,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{p.address?`${p.address}, ${p.city} ${p.state}`:fmt(p.purchasePrice)}{ec>0&&<span style={{color:"var(--blue)",marginLeft:6}}>{ec} expenses</span>}</div>
            </div>
            <div style={{textAlign:"right",marginRight:8}}><div style={{fontFamily:"var(--mono)",fontWeight:600,color:pos(pm.mcf)?"var(--green)":"var(--red)",fontSize:14}}>{fmt(pm.mcf)}/mo</div><div style={{fontSize:10,color:"var(--text-3)"}}>CoC {pct(pm.coc)}</div></div>
            <span style={{color:"var(--text-3)",fontSize:16}}>›</span>
            <button className="btn btn-red btn-sm" onClick={e=>{e.stopPropagation();const pid=props[i]?.id;setProps(prev=>prev.filter((_,j)=>j!==i));if(pid){const ne={...exps};delete ne[pid];setExps(ne)}}} style={{flexShrink:0,fontSize:10}}>Delete</button>
          </div>
        )})}
      </div>}
    </div>
  );
}

// ── DEAL UNDERWRITER ────────────────────────────────────
function Deal(){
  const[d,setD]=useState({dealName:"Sample Deal",dealType:"Residential",analyst:"",address:"",askingPrice:300000,offerPrice:280000,closingCosts:6000,rehabBudget:15000,downPaymentPct:25,interestRate:7.0,loanTerm:30,grossRent:2500,vacancyPct:5,otherIncome:0,propertyTax:300,insurance:150,repairs:100,mgmtFeePct:8,hoa:0,otherExpenses:50,holdPeriod:5,appreciationPct:3,rentGrowthPct:2,exitCapRate:7,minCoC:8,minIRR:12,minCapRate:6});
  const up=(k,v)=>setD(p=>({...p,[k]:v}));const m=getDealMetrics(d);
  const vc=m.score===3?"var(--green)":m.score>=2?"var(--accent)":"var(--red)";const vb=m.score===3?"var(--green-bg)":m.score>=2?"var(--accent-bg)":"var(--red-bg)";
  function DF({label,k,pfx,sfx,type="number"}){return<div style={{marginBottom:8}}><label style={{fontSize:10,fontWeight:600,color:"var(--text-3)",textTransform:"uppercase",letterSpacing:".7px",marginBottom:3,display:"block"}}>{label}</label><div style={{position:"relative"}}>{pfx&&<span style={{position:"absolute",left:10,top:"50%",transform:"translateY(-50%)",fontSize:11,color:"var(--text-3)"}}>{pfx}</span>}<input className="field" type={type} value={d[k]} onChange={e=>up(k,type==="text"?e.target.value:e.target.value===""?"":Number(e.target.value))} style={{fontSize:12,padding:"8px 10px",paddingLeft:pfx?22:10,paddingRight:sfx?28:10}}/>{sfx&&<span style={{position:"absolute",right:10,top:"50%",transform:"translateY(-50%)",fontSize:10,color:"var(--text-3)"}}>{sfx}</span>}</div></div>}
  return (
    <div className="anim-enter" style={{maxWidth:1120,margin:"0 auto",padding:"28px 20px"}}>
      <h2 style={{fontSize:22,fontWeight:800,marginBottom:20}}>Deal Underwriter</h2>
      <div style={{textAlign:"center",padding:"14px 20px",borderRadius:10,fontSize:18,fontWeight:800,marginBottom:20,background:vb,color:vc,border:`1px solid ${vc}`}}>{m.verdict}</div>
      <div className="rsp" style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:10,marginBottom:16}}>
        <div className="card" style={{padding:18}}><div className="section-label">Deal Info</div><DF label="Name" k="dealName" type="text"/><DF label="Type" k="dealType" type="text"/><DF label="Analyst" k="analyst" type="text"/><DF label="Address" k="address" type="text"/></div>
        <div className="card" style={{padding:18}}><div className="section-label">Purchase</div><DF label="Asking" k="askingPrice" pfx="$"/><DF label="Offer" k="offerPrice" pfx="$"/><DF label="Closing" k="closingCosts" pfx="$"/><DF label="Rehab" k="rehabBudget" pfx="$"/></div>
        <div className="card" style={{padding:18}}><div className="section-label">Financing</div><DF label="Down" k="downPaymentPct" sfx="%"/><DF label="Rate" k="interestRate" sfx="%"/><DF label="Term" k="loanTerm" sfx="yr"/></div>
        <div className="card" style={{padding:18}}><div className="section-label">Hurdles</div><DF label="Min CoC" k="minCoC" sfx="%"/><DF label="Min IRR" k="minIRR" sfx="%"/><DF label="Min Cap" k="minCapRate" sfx="%"/></div>
      </div>
      <div className="rsp" style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:10,marginBottom:16}}>
        <div className="card" style={{padding:18}}><div className="section-label">Income</div><DF label="Rent" k="grossRent" pfx="$"/><DF label="Vacancy" k="vacancyPct" sfx="%"/><DF label="Other" k="otherIncome" pfx="$"/></div>
        <div className="card" style={{padding:18}}><div className="section-label">Expenses</div><DF label="Tax" k="propertyTax" pfx="$"/><DF label="Insurance" k="insurance" pfx="$"/><DF label="Repairs" k="repairs" pfx="$"/><DF label="Mgmt" k="mgmtFeePct" sfx="%"/><DF label="HOA" k="hoa" pfx="$"/><DF label="Other" k="otherExpenses" pfx="$"/></div>
        <div className="card" style={{padding:18}}><div className="section-label">Hold & Exit</div><DF label="Hold" k="holdPeriod" sfx="yr"/><DF label="Apprec" k="appreciationPct" sfx="%"/><DF label="Rent Gr" k="rentGrowthPct" sfx="%"/><DF label="Exit Cap" k="exitCapRate" sfx="%"/></div>
      </div>
      <div className="rsp" style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
        <div className="card-flush"><div style={{padding:"16px 18px"}}><div className="section-label">Returns vs. Targets</div></div><table className="tbl"><thead><tr><th>Metric</th><th>Actual</th><th>Target</th><th>Status</th></tr></thead><tbody>
          {[["Cash-on-Cash",m.coc,d.minCoC,m.cocMet],["IRR",m.irr,d.minIRR,m.irrMet],["Cap Rate",m.cap,d.minCapRate,m.capMet]].map(([l,a,t,ok])=><tr key={l}><td>{l}</td><td style={{textAlign:"right"}}>{pct(a)}</td><td style={{textAlign:"right"}}>{pct(t)}</td><td style={{textAlign:"right",fontWeight:600,color:ok?"var(--green)":"var(--red)"}}>{ok?"✓ Met":"✗ Miss"}</td></tr>)}
        </tbody></table></div>
        <div className="card">
          <div className="section-label">Stress Test</div>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
            {[["Break-Even",fmt(m.beRent)+"/mo"],["Cushion",fmt(m.cushion)+"/mo",pos(m.cushion)],["Max Vacancy",pct(m.maxVac)],["Total Return",fmt(m.totalRet),pos(m.totalRet)]].map(([l,v,c])=><div key={l} className="kpi" style={{padding:12}}><div className="kpi-num" style={{fontSize:15,color:c===true?"var(--green)":c===false?"var(--red)":"var(--text)"}}>{v}</div><div className="kpi-sub" style={{fontSize:9}}>{l}</div></div>)}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── APP ─────────────────────────────────────────────────
export default function App(){
  const[user,setUser]=useState(()=>{try{return JSON.parse(localStorage.getItem("rei_user"))||null}catch{return null}});
  const[page,setPage]=useState("home");
  function logout(){localStorage.removeItem("rei_token");localStorage.removeItem("rei_user");setUser(null);setPage("home")}
  if(!user)return<><style>{CSS}</style><AuthPage onAuth={u=>{setUser(u);setPage("home")}}/></>;
  return<><style>{CSS}</style><div style={{minHeight:"100vh",background:"var(--bg)"}}>
    <Nav page={page} onNav={setPage} user={user} onLogout={logout}/>
    {page==="home"&&<Home onNav={setPage} user={user}/>}
    {page==="portfolio"&&<Portfolio/>}
    {page==="deal"&&<Deal/>}
  </div></>;
}
