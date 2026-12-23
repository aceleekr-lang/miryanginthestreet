// =============================================================
// 밀양 워케이션 모드 (v1, 2026-12-16)
// 주소에 workation 이 들어 있거나 ?w=1 로 접속하면 켜집니다.
// 인더스트립 화면·데이터는 건드리지 않고, 아래 wkInstall()이 화면을 덧씌웁니다.
// =============================================================
window.W_ON = /workation/i.test(location.hostname) || new URLSearchParams(location.search).get('w') === '1';

let WK = wkBlank();
let wkSvIdx = 0;
const W_LIMIT = 150000;                       // 1인 지원 한도 (기본)
// 재단이 따로 정한 기업별 1인 한도 (기업명에 아래 글자가 들어 있으면 적용)
const W_LIMIT_BY_ORG = {};   // 2026-12-23 전 기업 1인 15만원·인원 제한 없음으로 통일
function wkLimitPP(org){ const o=String(org||'').replace(/\s/g,'');
  for(const k in W_LIMIT_BY_ORG) if(o.includes(k)) return W_LIMIT_BY_ORG[k]; return W_LIMIT; }
const W_CATS = ['숙박', '식비', '체험', '입장료'];
const W_SURVEY = [
  {id:'w2',t:'scale',q:'밀양 워케이션 프로그램 전반에 대해 얼마나 만족하십니까?',lo:'매우불만족',hi:'매우만족'},
  {id:'w3',t:'scale',q:'밀양 워케이션 숙박, 식사, 관광 체험에 대해 얼마나 만족하십니까?',lo:'매우불만족',hi:'매우만족'},
  {id:'w4',t:'scale',q:'향후 밀양 워케이션에 다시 참여하거나 주변에 추천할 의향이 있으십니까?',lo:'전혀없다',hi:'매우있다'},
  {id:'w5',t:'single',q:'밀양 디지털관광주민증을 발급받으셨습니까?',o:['방문 전 발급','방문 중 발급','기존 발급']},
  {id:'w6',t:'single',q:'디지털관광주민증의 혜택 및 할인 정보를 알고 계셨습니까?',o:['전혀 몰랐다','보통','알고 있었다']},
  {id:'w7',t:'single',q:'디지털관광주민증이 밀양 관광 소비 및 재방문에 도움이 된다고 생각하십니까?',o:['매우 그렇다','그렇다','보통','아니다','전혀 아니다']},
  {id:'w8',t:'textarea',q:'밀양 워케이션 및 관광 활성화를 위해 개선사항이나 추가 의견이 있다면 작성해 주십시오.'},
];

function wkBlank(){ return {period_s:'',period_e:'',purpose:'',content:'',effect:'',bank_path:'',expenses:[],vamt:{},ddate:[],surveys:{},meet:[]}; }
function wkNum(x){ return Number(String(x??'').replace(/\D/g,''))||0; }
function wkWon(n){ return Number(n||0).toLocaleString('ko-KR')+'원'; }
async function wkSave(){
  const r = await rpc('fn_w_save',{p_token:TOKEN,p_wk:WK});
  if(r&&r.error){ alert('저장에 실패했어요. 통신 상태를 확인하고 다시 시도해 주세요.'); return false; }
  return true;
}
function wkThumb(path){ return path ? localStorage.getItem('thv_'+path) : null; }

// ---------- 정산 계산 ----------
function wkCalc(){
  // 담당자가 팀원 명단에도 들어 있으면 한 명으로 계산 (이름 기준 중복 제거)
  const n = new Set(personsList().map(p=>String(p.name||'').replace(/\s/g,''))).size;
  const visitSum = VISITS.filter(visitReady).reduce((s,vi)=>s+wkNum((WK.vamt||{})[vi.id]),0);
  const etcSum = (WK.expenses||[]).reduce((s,e)=>s+wkNum(e.amount),0);
  const pp = wkLimitPP(ME&&ME.org), total = visitSum+etcSum, limit = n*pp;
  return {n, pp, visitSum, etcSum, total, limit, support:Math.min(total,limit), self:Math.max(0,total-limit)};
}
function wkInfoOk(){ return !!(WK.period_s&&WK.period_e&&WK.purpose&&WK.content&&WK.effect); }
function wkDatesOk(){ return personsList().every((_,i)=>(WK.ddate||[])[i]); }
function wkExpOk(){ return !!WK.bank_path && (WK.expenses||[]).every(e=>e.place&&wkNum(e.amount)>0&&e.receipt_path); }
function wkVisitsOk(){ const r=VISITS.filter(visitReady); return r.length>=2 && r.every(vi=>wkNum((WK.vamt||{})[vi.id])>0); }
function wkMeetOk(){ return (WK.meet||[]).filter(Boolean).length>=1; }
function wkSurveyCount(){ return personsList().filter((_,i)=>(WK.surveys||{})[i]).length; }
function wkSurveyAvg(){
  const rs = Object.values(WK.surveys||{}); if(!rs.length) return null;
  const vals = rs.flatMap(r=>['w2','w3','w4'].map(k=>Number(r[k])||0));
  return Math.round(vals.reduce((a,b)=>a+b,0)/vals.length*100)/100;
}

// ---------- 사진 업로드 공통 ----------
function wkPick(kind, done){
  const inp=document.createElement('input');inp.type='file';inp.accept='image/*';
  inp.onchange=async()=>{ if(!inp.files[0])return;
    try{
      const blob=await compress(inp.files[0],{max:2000,q:0.9});
      const path=`wk/${kind}_${Date.now()}_${Math.random().toString(36).slice(2,8)}.jpg`;
      const busy=showBusy();
      const {error}=await sb.storage.from(C.STORAGE_BUCKET).upload(path,blob,{contentType:'image/jpeg'});
      busy.remove();
      if(error){alert('업로드에 실패했어요. 통신 상태를 확인하고 다시 시도해 주세요.\n\n(오류: '+(error.message||'알 수 없음')+')');return;}
      try{const tb=await compress(inp.files[0],{max:320,q:0.6});
        const url=await new Promise(r=>{const fr=new FileReader();fr.onload=()=>r(fr.result);fr.readAsDataURL(tb);});
        localStorage.setItem('thv_'+path,url);}catch(e){}
      done(path);
    }catch(e){alert('이미지를 처리하지 못했어요. 다른 사진으로 시도해 주세요.');}
  };
  inp.click();
}
function wkSlot(path,label,onclick,icon){
  const th=wkThumb(path);
  return `<div class="slot ${path?'done':''}" onclick="${onclick}">
    ${path?`${th?`<img src="${th}" alt="">`:`<span style="font-size:22px">✅</span><span>업로드 완료</span>`}<div class="tag">${label} · 다시 올리기</div>`
          :`<span style="font-size:22px">${icon||'🧾'}</span><span>${label}<br>탭해서 첨부</span>`}</div>`;
}

// ---------- 행사 정보 ----------
function wkOpenInfo(){
  document.getElementById('wi-s').value=WK.period_s||'';
  document.getElementById('wi-e').value=WK.period_e||'';
  document.getElementById('wi-purpose').value=WK.purpose||'';
  document.getElementById('wi-content').value=WK.content||'';
  document.getElementById('wi-effect').value=WK.effect||'';
  document.getElementById('wi-err').classList.remove('on');
  show('sc-wkinfo');
}
async function wkSaveInfo(){
  const g=id=>document.getElementById(id).value.trim();
  const err=document.getElementById('wi-err');
  const d={period_s:g('wi-s'),period_e:g('wi-e'),purpose:g('wi-purpose'),content:g('wi-content'),effect:g('wi-effect')};
  if(!d.period_s||!d.period_e||!d.purpose||!d.content||!d.effect) return showErr(err,'모든 항목을 입력해 주세요.');
  if(d.period_e<=d.period_s) return showErr(err,'1박 이상 체류가 조건이에요. 종료일을 시작일 다음 날 이후로 입력해 주세요.');
  Object.assign(WK,d);
  if(await wkSave()){ show('sc-home'); refreshHome(); }
}

// ---------- 지출·정산 ----------
function wkOpenExp(){ wkRenderExp(); show('sc-wkexp'); }
function wkRenderExp(){
  const ex=WK.expenses||[];
  document.getElementById('we-list').innerHTML = ex.map((e,i)=>`
    <div class="vcard"><h4>기타 지출 ${i+1}</h4>
      <label class="f">이용한 곳 (상호)</label>
      <input class="t" value="${esc(e.place||'')}" placeholder="예: ○○호텔" onchange="wkExpSet(${i},'place',this.value)">
      <label class="f">구분</label>
      <select class="t" onchange="wkExpSet(${i},'cat',this.value)">${W_CATS.map(c=>`<option ${e.cat===c?'selected':''}>${c}</option>`).join('')}</select>
      <label class="f">영수증 금액 (원)</label>
      <input class="t" inputmode="numeric" value="${e.amount?Number(e.amount).toLocaleString('ko-KR'):''}" placeholder="예: 120,000" onchange="wkExpSet(${i},'amount',this.value)">
      <div class="slots" style="margin-top:10px">${wkSlot(e.receipt_path,'영수증',`wkExpReceipt(${i})`)}</div>
      <p class="center" style="margin-top:8px"><button class="linkbtn" onclick="wkExpDel(${i})">이 지출 삭제</button></p>
    </div>`).join('') || '<p style="font-size:14px;color:var(--sub);text-align:center;padding:6px 0 14px">등록업소 방문지 외에 쓴 비용(등록업소가 아닌 숙박·식사 등)이 있으면 추가해 주세요.</p>';
  document.getElementById('we-bank').innerHTML = wkSlot(WK.bank_path,'통장사본','wkBank()','🏦');
  wkRenderSum();
}
function wkRenderSum(){
  const c=wkCalc();
  document.getElementById('we-sum').innerHTML = `
    <b style="font-size:15px">정산 미리보기 (참여 ${c.n}명)</b>
    <table style="width:100%;font-size:14px;margin-top:8px;border-collapse:collapse">
      <tr><td>등록업소 방문 영수증</td><td style="text-align:right">${wkWon(c.visitSum)}</td></tr>
      <tr><td>기타 지출</td><td style="text-align:right">${wkWon(c.etcSum)}</td></tr>
      <tr style="border-top:1px solid var(--pine-line)"><td><b>총 지출</b></td><td style="text-align:right"><b>${wkWon(c.total)}</b></td></tr>
      <tr><td>지원 한도 (1인 ${c.pp/10000}만원 × ${c.n}명)</td><td style="text-align:right">${wkWon(c.limit)}</td></tr>
      <tr><td><b style="color:var(--pine-deep)">지원 예상액</b></td><td style="text-align:right"><b style="color:var(--pine-deep)">${wkWon(c.support)}</b></td></tr>
      <tr><td>기업 부담</td><td style="text-align:right">${wkWon(c.self)}</td></tr>
    </table>
    <p style="font-size:12.5px;color:var(--sub);margin-top:8px">실제 입금액은 재단의 영수증 확인 후 확정됩니다. 지원 불가 항목이 포함된 금액은 제외될 수 있어요.</p>`;
}
async function wkExpSet(i,k,val){ WK.expenses[i][k] = k==='amount'?wkNum(val):val.trim(); wkRenderSum(); await wkSave(); }
function wkExpAdd(){ (WK.expenses=WK.expenses||[]).push({place:'',cat:'숙박',amount:0,receipt_path:''}); wkRenderExp(); }
async function wkExpDel(i){ if(!confirm('이 지출을 삭제할까요?'))return; WK.expenses.splice(i,1); await wkSave(); wkRenderExp(); }
function wkExpReceipt(i){ wkPick('receipt', async p=>{ WK.expenses[i].receipt_path=p; await wkSave(); wkRenderExp(); }); }
function wkBank(){ wkPick('bank', async p=>{ WK.bank_path=p; await wkSave(); wkRenderExp(); }); }
function wkExpDone(){
  const bad=(WK.expenses||[]).findIndex(e=>!e.place||!wkNum(e.amount)||!e.receipt_path);
  if(bad>=0){ alert(`기타 지출 ${bad+1}의 상호·금액·영수증을 모두 채워주세요.\n쓰지 않는 칸이면 삭제해 주세요.`); return; }
  if(!WK.bank_path){ alert('지원금 입금을 위해 통장사본을 올려주세요.'); return; }
  show('sc-home'); refreshHome();
}
// ---------- 워크숍·회의 사진 (장소 표기 없음, 1장 이상) ----------
function wkMeetAdd(){ wkPick('meet', async p=>{ (WK.meet=WK.meet||[]).push(p); await wkSave(); wkRenderHome(); renderSubmit(); }); }
function wkMeetReplace(i){ wkPick('meet', async p=>{ WK.meet[i]=p; await wkSave(); wkRenderHome(); renderSubmit(); }); }
async function wkMeetDel(){ if(!(WK.meet||[]).length||!confirm('마지막 사진을 지울까요?'))return; WK.meet.pop(); await wkSave(); wkRenderHome(); renderSubmit(); }
async function wkSetVamt(id,val){ WK.vamt=WK.vamt||{}; WK.vamt[id]=wkNum(val); await wkSave(); renderSubmit(); wkRenderHome(); }
async function wkSetDdate(i,val){ WK.ddate=WK.ddate||[]; WK.ddate[i]=val; for(let k=0;k<WK.ddate.length;k++) if(WK.ddate[k]===undefined) WK.ddate[k]=''; await wkSave(); }

// ---------- 홈 추가 영역 ----------
function wkRenderHome(){
  const el=document.getElementById('wk-home'); if(!el) return;
  const c=wkCalc();
  const mark=ok=>ok?'✅':'⬜';
  el.innerHTML=`
    <button class="btn line" style="margin-bottom:6px;text-align:left" onclick="wkOpenInfo()">${mark(wkInfoOk())} 행사 정보 입력 <span style="font-size:13px;color:var(--sub)">— 방문 기간·목적 (결과보고서용)</span></button>
    <button class="btn line" style="margin-bottom:6px;text-align:left" onclick="wkOpenExp()">${mark(wkExpOk())} 지출·정산 입력 <span style="font-size:13px;color:var(--sub)">— 총 ${wkWon(c.total)} / 한도 ${wkWon(c.limit)}</span></button>
    <button class="btn line" style="margin-bottom:14px;text-align:left" onclick="wkOpenSurvey()">${mark(wkSurveyCount()===c.n)} 만족도 조사 <span style="font-size:13px;color:var(--sub)">— ${wkSurveyCount()}/${c.n}명 응답</span></button>
    <div class="vcard"><h4>${mark(wkMeetOk())} 워크숍·회의 사진 <span style="font-size:13px;color:var(--sub);font-weight:500">(1장 이상 · 장소는 적지 않아도 돼요)</span></h4>
      <div class="slots" style="margin-top:10px;flex-wrap:wrap">${(WK.meet||[]).map((m,i)=>wkSlot(m,'회의 사진 '+(i+1),`wkMeetReplace(${i})`,'📷')).join('')}${wkSlot('','회의 사진 추가','wkMeetAdd()','📷')}</div>
      ${(WK.meet||[]).length?`<p class="center" style="margin-top:8px"><button class="linkbtn" onclick="wkMeetDel()">마지막 사진 지우기</button></p>`:''}
    </div>
    <h3 style="font-size:16px;margin:4px 0 10px">등록업소 방문 인증 <span style="font-size:13px;color:var(--sub);font-weight:500">(서로 다른 2곳 이상)</span></h3>`;
}

// ---------- 만족도 조사 (참여자별) ----------
function wkOpenSurvey(){
  const ps=personsList(); const next=ps.findIndex((_,i)=>!(WK.surveys||{})[i]);
  wkSvIdx = next<0?0:next; renderSurvey(); show('sc-survey');
}
function wkRenderSurvey(){
  const ps=personsList(), cur=(WK.surveys||{})[wkSvIdx]||{};
  const chips=ps.map((p,i)=>`<button class="${i===wkSvIdx?'on':''}" onclick="wkSvIdx=${i};renderSurvey();window.scrollTo(0,0)">${(WK.surveys||{})[i]?'✓ ':''}${esc(p.name)}</button>`).join('');
  document.getElementById('survey-body').innerHTML =
    `<div class="filters">${chips}</div>
     <div class="sq"><div class="qt">1. 성함(기업명)</div><input class="t" value="${esc(ps[wkSvIdx].name)} (${esc(ME.org)})" disabled></div>`+
    W_SURVEY.map((s,i)=>{
      let body='';
      if(s.t==='textarea') body=`<textarea class="t" id="sv-${s.id}" rows="3" style="resize:vertical" placeholder="의견이 없으면 '없음'이라고 적어주세요">${esc(cur[s.id]||'')}</textarea>`;
      else if(s.t==='scale') body=`<div style="display:flex;align-items:center;gap:6px;font-size:12.5px;color:var(--sub)"><span>${s.lo}</span>
        <div style="flex:1;display:flex;justify-content:space-around">${[1,2,3,4,5].map(n=>`<label style="text-align:center;cursor:pointer;font-size:14px;color:var(--ink)">${n}<br><input type="radio" name="sv-${s.id}" value="${n}" ${String(cur[s.id])===String(n)?'checked':''} style="width:22px;height:22px;accent-color:var(--pine)"></label>`).join('')}</div>
        <span>${s.hi}</span></div>`;
      else body=s.o.map(o=>`<label class="sopt"><input type="radio" name="sv-${s.id}" value="${o}" ${cur[s.id]===o?'checked':''}>${o}</label>`).join('');
      return `<div class="sq" id="sq-${s.id}"><div class="qt">${i+2}. ${s.q}</div>${body}</div>`;
    }).join('');
}
async function wkSurveySubmit(){
  const err=document.getElementById('sv-err');err.classList.remove('on');
  const ps=personsList(), ans={name:ps[wkSvIdx].name};
  for(const s of W_SURVEY){
    const val = s.t==='textarea' ? document.getElementById('sv-'+s.id).value.trim()
      : (document.querySelector(`input[name="sv-${s.id}"]:checked`)||{}).value;
    if(!val){ const el=document.getElementById('sq-'+s.id);
      el.scrollIntoView({behavior:'smooth',block:'center'}); el.style.borderColor='var(--coral)';
      return showErr(err,'응답하지 않은 문항이 있어요.'); }
    ans[s.id]=val;
  }
  WK.surveys=WK.surveys||{}; WK.surveys[wkSvIdx]=ans;
  if(!(await wkSave())) return;
  const next=ps.findIndex((_,i)=>!WK.surveys[i]);
  if(next<0){ alert('참여자 전원의 만족도 조사가 끝났어요. 감사합니다!'); show('sc-home'); refreshHome(); }
  else{ alert(`${ps[wkSvIdx].name}님 응답이 저장되었어요.\n다음은 ${ps[next].name}님 차례예요. 휴대폰을 건네주세요.`); wkSvIdx=next; renderSurvey(); window.scrollTo(0,0); }
}
function wkSurveyPayload(){
  const ps=personsList();
  return {program:'workation', avg:wkSurveyAvg(), responses:ps.map((p,i)=>Object.assign({name:p.name},(WK.surveys||{})[i]||{}))};
}

// ---------- 제출 영역 / 완료 화면 ----------
function wkRenderSubmit(){
  const area=document.getElementById('submit-area'); const n=personsList().length;
  const items=[
    [proofsOk()&&wkDatesOk(),'주민증 발급 인증 (전원 캡처 + 발급일)','openDtcProof()'],
    [wkVisitsOk(),'등록업소 2곳 이상 (업체·사진 2장·영수증·금액)',''],
    [wkMeetOk(),'워크숍·회의 사진 1장 이상',''],
    [wkInfoOk(),'행사 정보 입력','wkOpenInfo()'],
    [wkExpOk(),'지출·정산 입력 + 통장사본','wkOpenExp()'],
    [wkSurveyCount()===n,`만족도 조사 ${wkSurveyCount()}/${n}명`,'wkOpenSurvey()'],
  ];
  const all=items.every(x=>x[0]);
  area.innerHTML=`<div class="card"><b style="font-size:15px">제출 전 확인</b>`+
    items.map(([ok,label,fn])=>`<div style="font-size:14px;margin-top:8px;${fn&&!ok?'cursor:pointer':''}" ${fn&&!ok?`onclick="${fn}"`:''}>${ok?'✅':'⬜'} ${label}${fn&&!ok?' <span style="color:var(--coral)">→ 하러 가기</span>':''}</div>`).join('')+`</div>`+
    (all?`<button class="btn p" onclick="submitAll()">모두 제출하기</button>`
        :`<button class="btn g" onclick="tempSave()">여기까지 임시저장</button>
          <p style="font-size:12.5px;color:var(--sub);text-align:center;margin-top:8px">입력할 때마다 자동 저장돼요. 여섯 가지가 모두 ✅ 되면 제출할 수 있습니다.</p>`);
}
function wkRenderDone(){
  const c=wkCalc(), names=VISITS.filter(visitReady).map(x=>x.merchant_name), ps=personsList();
  const head=['응답자'].concat(W_SURVEY.filter(s=>s.t!=='textarea').map((_,i)=>'문'+(i+2)));
  const rows=ps.map((p,i)=>{const r=(WK.surveys||{})[i]||{};
    return `<tr><td style="padding:4px;border:1px solid var(--line)">${esc(p.name)}</td>`+
      W_SURVEY.filter(s=>s.t!=='textarea').map(s=>`<td style="padding:4px;border:1px solid var(--line);text-align:center">${esc(r[s.id]||'-')}</td>`).join('')+`</tr>`;}).join('');
  document.getElementById('done-summary').innerHTML=
    `<b style="font-size:15px">${esc(ME.org)} (담당자 ${esc(ME.name)} 외 ${ps.length-1}명)</b>
     <p style="font-size:14px;color:var(--sub);margin-top:6px">방문 기간: ${esc(WK.period_s)} ~ ${esc(WK.period_e)}<br>
     등록업소 방문: ${names.map(esc).join(', ')||'-'}<br>
     총 지출 ${wkWon(c.total)} · 지원 예상액 <b>${wkWon(c.support)}</b> · 기업 부담 ${wkWon(c.self)}<br>
     제출 시각: ${ME.submitted_at?new Date(ME.submitted_at).toLocaleString('ko-KR'):'-'}</p>
     <p style="font-size:14px;margin-top:12px"><b>만족도 조사 결과</b> — 참여 ${ps.length}명, 평균 <b>${wkSurveyAvg()??'-'}점</b> (5점 만점, 문2~4)</p>
     <table style="width:100%;font-size:12px;margin-top:6px;border-collapse:collapse"><tr>${head.map(h=>`<th style="padding:4px;border:1px solid var(--line);background:var(--pine-soft)">${h}</th>`).join('')}</tr>${rows}</table>`;
}

// ---------- 설치: 인더스트립 화면 위에 워케이션 화면을 덧씌움 ----------
function wkInstall(){
  const $=s=>document.querySelector(s);
  document.title='밀양 워케이션 · 참여기업 가이드';
  document.head.insertAdjacentHTML('beforeend','<style>textarea.t,select.t{width:100%;padding:13px 14px;font-size:16px;border:1.5px solid var(--line);border-radius:10px;font-family:inherit;background:#fff;color:var(--ink)}textarea.t:focus,select.t:focus{outline:none;border-color:var(--pine)}#wk-home .slots .slot{min-width:30%;max-width:48%}</style>');
  $('header.brand h1').innerHTML='밀양 워케이션 <span>· 참여기업 가이드</span>';
  // 시작 화면
  $('#sc-entry .title').innerHTML='밀양 워케이션<br>여기서 한 번에';
  $('#sc-entry .lead').innerHTML='2026 시군구연고산업육성사업 밀양 워케이션 참여기업용 안내입니다.<br>주민증 발급부터 방문 인증·정산·만족도 조사까지 여기서 끝내세요.';
  $('#sc-entry p[style]').innerHTML='<b style="color:var(--pine-deep)">지원</b> 1인 최대 15만원 (숙박·식비·체험료·입장료)<br><b style="color:var(--pine-deep)">조건</b> 1박 이상 체류 · 전원 주민증 발급 · 등록업소 2곳 이상 방문 인증';
  // 가입
  $('#sc-signup .title').textContent='기업 정보 입력';
  $('#sc-signup .lead').innerHTML='담당자 한 분이 가입해 주세요.<br>지원신청서에 적은 정보와 동일하게 적어주세요.';
  const lb=document.querySelectorAll('#sc-signup label.f');
  lb[0].textContent='기업명'; lb[1].textContent='담당자 성함'; lb[3].textContent='함께 참여한 직원 — 이름·직위';
  $('#sc-signup .card p[style]').textContent='담당자 본인은 적지 않아도 돼요. 워케이션에 참여한 직원을 모두 등록해 주세요. (지원 한도는 참여 인원 수로 계산됩니다)';
  $('#sc-signup .btn.line[type=button]').textContent='+ 직원 추가';
  addMemberRow=function(){
    const d=document.createElement('div');d.className='tm-row';
    d.style.cssText='display:flex;gap:8px;margin-bottom:8px;align-items:center';
    d.innerHTML=`<input class="t tm-name" placeholder="이름" style="flex:1">
      <input class="t tm-rel" placeholder="직위 (예: 부장)" style="flex:1">
      <button type="button" style="background:none;border:none;font-size:18px;color:var(--sub);cursor:pointer;padding:6px" onclick="this.parentElement.remove()">✕</button>`;
    document.getElementById('tm-list').appendChild(d);
  };
  signupConfirm=function(){
    const org=v('su-org'),name=v('su-name'),phone=v('su-phone'),pin=v('su-pin'),pin2=v('su-pin2');
    const err=document.getElementById('su-err');err.classList.remove('on');
    if(!org||!name){return showErr(err,'기업명과 담당자 성함을 입력해 주세요.');}
    if(phone.replace(/\D/g,'').length<10){return showErr(err,'연락처를 정확히 입력해 주세요.');}
    const members=memberRows();
    if(members.some(m=>!m.name||!m.relation)){return showErr(err,'직원의 이름과 직위를 모두 채우거나 빈 줄은 ✕로 지워주세요.');}
    if(!/^\d{6}$/.test(pin)){return showErr(err,'핀번호는 숫자 6자리예요.');}
    if(pin!==pin2){return showErr(err,'핀번호 확인이 일치하지 않아요.');}
    const tmTxt=members.length?`\n함께 참여한 직원 ${members.length}명: ${members.map(m=>`${m.name}(${m.relation})`).join(', ')}`:'\n함께 참여한 직원: 없음 (담당자 1명만 참여)';
    if(!confirm(`입력하신 정보가 맞는지 확인해 주세요.\n\n기업명: ${org}\n담당자: ${name}\n연락처: ${phone}${tmTxt}\n\n총 참여 인원 ${members.length+1}명 (지원 한도 ${((members.length+1)*wkLimitPP(org)/10000)}만원)\n이대로 가입할까요?`))return;
    signup(org,name,phone,pin,members);
  };
  // 안내·의무
  $('#sc-duty .title').textContent='지원 조건 안내';
  $('#sc-duty .duty-panel').innerHTML=`<b style="color:var(--danger)">꼭 확인해 주세요</b>
    <p>① <b>1박 이상 체류</b> (1일차 기업행사, 2일차 자유관광)<br>
    ② <b>참여자 전원 디지털관광주민증(밀양시) 발급</b><br>
    ③ <b>디지털관광주민증 등록업소 서로 다른 2곳 이상 방문·인증</b> (참여자 전원 얼굴이 나온 사진 2장 + 영수증)<br>
    ④ 기업에서 먼저 결제 → 영수증 제출 → 확인 후 기업 계좌로 입금</p>
    <p style="margin-top:8px"><b>지원 불가:</b> 주류, 마트 장보기, 주차비 등. 1인 <span class="wk-pp">15</span>만원을 넘는 금액은 기업 부담입니다.</p>
    <p style="margin-top:8px">증빙이 빠지거나 조건을 채우지 못하면 <b>지원금이 지급되지 않을 수 있습니다.</b></p>`;
  $('#ck3w b').textContent='위 내용을 확인하였으며, 조건과 증빙 제출에 동의합니다';
  // 홈
  $('#sc-home .title').textContent='워케이션 제출';
  $('#sc-home .card').innerHTML=`<b style="font-size:15px">등록업소 방문 인증 준비물 (방문지마다)</b>
    <p style="font-size:14px;color:var(--pine-deep);margin-top:6px">
    ① 참여자 전원의 얼굴이 나온 현장 사진 2장<br>
    ② 영수증 사진 — <b>날짜와 상호가 보이게</b> 촬영, 금액 입력<br>
    ③ 숙박도 등록업소(호텔·펜션 15곳)면 방문지로 인정돼요<br>
    ④ 워크숍·회의 사진 1장 이상 (장소 표기 없이 사진만)<br>
    <span style="font-size:13px">※ 카드 영수증 또는 카드단말기에서 출력된 현금 영수증만 인정됩니다.</span></p>`;
  const wh=document.createElement('div');wh.id='wk-home';
  const vl=document.getElementById('visit-list');vl.parentNode.insertBefore(wh,vl);
  // 설문 화면
  $('#sc-survey .lead').textContent='참여자 한 분씩 응답해 주세요. 이름을 눌러 응답자를 바꿀 수 있어요.';
  $('#sc-survey .btn.p').textContent='이 응답 저장하기';
  $('#sc-survey .btn.line').textContent='뒤로';
  // 완료·마감·푸터·방침
  $('#sc-done .lead').innerHTML='담당자 확인 후 보완이 필요하면 등록하신 연락처로 안내드려요.<br><b>아래 화면을 캡처해 두시면 만족도 조사 확인용으로 쓸 수 있어요.</b>';
  $('#sc-closed .lead').innerHTML='밀양 워케이션에 함께해 주셔서 감사합니다.<br>문의: 밀양문화관광재단';
  $('footer.fine').firstChild.textContent='밀양 워케이션 참여기업 가이드 · 밀양문화관광재단';
  $('#m-policy .policy').innerHTML=`<h4>수집 주체</h4>밀양문화관광재단
    <h4>수집 항목</h4>담당자의 소속·성함·연락처, 참여 직원의 성명·직위 / 디지털관광주민증 화면 캡처와 발급일 / 방문 증빙자료(참여자 얼굴이 포함된 현장 사진, 영수증 사진) / 지출 내역과 통장사본 / 만족도 조사 응답
    <h4>수집·이용 목적</h4>밀양 워케이션 참여기업의 방문 사실 확인, 지원금 정산 및 지급, 사업 결과 보고
    <h4>보유 및 파기</h4>정산 및 감사 규정에 따라 수집일로부터 5년간 보관 후 지체 없이 파기합니다.
    <h4>얼굴 사진에 관하여</h4>얼굴이 포함된 현장 사진은 방문 사실 확인과 결과보고서 작성 목적으로만 이용하며, 홍보 등 다른 목적으로 사용하지 않습니다.
    <h4>동의 거부 권리</h4>동의를 거부하실 수 있으나, 이 경우 증빙 접수가 불가하여 지원금이 지급되지 않을 수 있습니다.`;
  document.querySelectorAll('#app small, #app .tip').forEach(el=>{
    el.innerHTML=el.innerHTML.replace(/밀양인더스트립/g,'밀양 워케이션').replace('대표자 소속·성함·연락처, 팀원 성명·관계, 증빙자료','담당자 소속·성함·연락처, 직원 성명·직위, 증빙자료·통장사본').replace(/팀원 전원/g,'참여자 전원'); });

  // 추가 화면
  const foot=$('footer.fine');
  foot.insertAdjacentHTML('beforebegin',`
  <section class="screen" id="sc-wkinfo">
    <h2 class="title">행사 정보</h2>
    <p class="lead">결과보고서에 들어가는 내용이에요. 간단히 적어주시면 됩니다.</p>
    <div class="card">
      <label class="f">방문 시작일</label><input class="t" type="date" id="wi-s">
      <label class="f">방문 종료일</label><input class="t" type="date" id="wi-e">
      <label class="f">방문 목적</label>
      <textarea class="t" id="wi-purpose" rows="2" placeholder="예: 기업의 업무 효율 향상, 경영계획 수립, 역량 강화"></textarea>
      <label class="f">주요 내용</label>
      <textarea class="t" id="wi-content" rows="3" placeholder="예: 2027년 사업계획 수립 워크숍, 밀양 관광자원 체험"></textarea>
      <label class="f">기대효과</label>
      <textarea class="t" id="wi-effect" rows="3" placeholder="예: 2027년도 사업 목표와 세부 추진 방향 구체화, 재충전을 통한 업무 집중도 향상"></textarea>
      <p class="err" id="wi-err"></p>
    </div>
    <button class="btn p" onclick="wkSaveInfo()">저장</button>
    <button class="btn line" onclick="show('sc-home');refreshHome()">뒤로</button>
  </section>
  <section class="screen" id="sc-wkexp">
    <h2 class="title">지출·정산</h2>
    <p class="lead">등록업소 방문지의 영수증 금액은 방문 인증 칸에 적어주세요.<br>여기에는 <b>그 외에 쓴 비용</b>과 통장사본을 올립니다.</p>
    <div class="notice"><b>지원 항목</b><p>숙박비, 식비, 체험료, 관광지 입장료 (등록업소가 아니어도 됩니다)</p>
      <b style="display:block;margin-top:6px">지원 불가</b><p>주류, 마트 장보기, 주차비 등</p></div>
    <div id="we-list" style="margin-top:14px"></div>
    <button class="btn g" onclick="wkExpAdd()">+ 기타 지출 추가</button>
    <div class="card" style="margin-top:16px"><b style="font-size:15px">통장사본 (지원금 입금 계좌)</b>
      <p style="font-size:13px;color:var(--sub);margin:4px 0 10px">기업 명의 계좌의 통장사본을 올려주세요.</p>
      <div class="slots" id="we-bank"></div></div>
    <div class="card" id="we-sum" style="background:var(--pine-soft);border-color:var(--pine-line)"></div>
    <button class="btn p" onclick="wkExpDone()">완료</button>
  </section>`);

  // 함수 덧씌우기
  const _loadMe=loadMe;
  loadMe=async function(route){
    if(TOKEN){ const r=await rpc('fn_w_get',{p_token:TOKEN}); if(r&&!r.error) WK=Object.assign(wkBlank(),r.wk||{}); }
    const out=await _loadMe(route); if(ME) wkLimitText(); return out;
  };
  const _signup=signup;
  signup=async function(org,name,phone,pin,members){ WK=wkBlank(); await _signup(org,name,phone,pin,members); if(TOKEN&&ME&&ME.status==='joined'){ await wkSave(); wkLimitText(); } };
  const _logout=logout; logout=function(){ WK=wkBlank(); _logout(); };
  const _visitCard=visitCard;
  visitCard=function(vi,i){
    const d=_visitCard(vi,i), amt=wkNum((WK.vamt||{})[vi.id]);
    const box=document.createElement('div');
    box.innerHTML=`<label class="f" style="margin-top:10px">영수증 금액 (원)</label>
      <input class="t" inputmode="numeric" value="${amt?amt.toLocaleString('ko-KR'):''}" placeholder="예: 46,000" onchange="wkSetVamt('${vi.id}',this.value)">`;
    d.insertBefore(box,d.lastElementChild); return d;
  };
  const _refreshHome=refreshHome;
  refreshHome=async function(){
    await _refreshHome();
    document.querySelector('#home-status span').textContent='정산 마감이 임박했어요. 방문을 마치면 바로 제출해 주세요. 입력 내용은 자동 저장됩니다.';
    wkRenderHome();
  };
  window.wkLimitText=function(){ const pp=wkLimitPP(ME&&ME.org)/10000; document.querySelectorAll('.wk-pp').forEach(e=>e.textContent=pp); };
  const _renderDtcp=renderDtcp;
  renderDtcp=function(){
    _renderDtcp();
    document.getElementById('dtcp-list').insertAdjacentHTML('beforeend',
      `<div class="card" style="margin-top:12px"><b style="font-size:15px">주민증 발급일</b>
       <p style="font-size:13px;color:var(--sub);margin:4px 0 8px">각자 디지털관광주민증을 발급받은 날짜를 적어주세요.</p>`+
      personsList().map((p,i)=>`<label class="f">${esc(p.name)}</label><input class="t" type="date" value="${esc((WK.ddate||[])[i]||'')}" onchange="wkSetDdate(${i},this.value)">`).join('')+`</div>`);
  };
  const _dtcpDone=dtcpDone;
  dtcpDone=function(){ if(proofsOk()&&!wkDatesOk()){ alert('참여자 전원의 주민증 발급일을 적어주세요.'); return; } _dtcpDone(); };
  // 워케이션은 숙박 등록업소(15곳)도 방문 인증 대상
  const _loadMerchants=loadMerchants;
  loadMerchants=async function(){
    await _loadMerchants();
    try{ const t=await (await fetch('merchants_lodging.csv')).text();
      MERCHANTS=MERCHANTS.concat(Papa.parse(t,{header:true,skipEmptyLines:true}).data); }catch(e){}
  };
  personsList=function(){ return [{name:(ME&&ME.name)||'담당자',relation:'담당자'}].concat((ME&&ME.team_members)||[]); };
  renderSurvey=wkRenderSurvey;
  surveySubmit=wkSurveySubmit;
  renderSubmit=wkRenderSubmit;
  submitAll=function(){ doSubmit(wkSurveyPayload()); };
  renderDone=wkRenderDone;
}
