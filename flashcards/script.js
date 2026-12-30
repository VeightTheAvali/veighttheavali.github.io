const S = [
  ["konnichiwa", "dobrý den"],
  ["arigatou", "děkuji"],
  ["sumimasen", "promiňte"],
  ["ohayou", "dobré ráno"],
  ["sayounara", "na shledanou"],
  ["hai", "ano"],
  ["iie", "ne"]
];

const W = [
  ["mizu", "voda"],
  ["taberu", "jíst"],
  ["nomu", "pít"],
  ["nihon", "Japonsko"],
  ["gakkou", "škola"],
  ["tomodachi", "kamarád"],
  ["sensei", "učitel"],
  ["ookii", "velký"],
  ["chiisai", "malý"],
  ["kyou", "dnes"],
  ["ashita", "zítra"],
  ["iku", "jít"],
  ["miru", "vidět"]
];

const mk = a => a.map(([ro, cs]) => ({ro, cs}));
const $ = id => document.getElementById(id);

/* romaji -> hiragana */
const R={k:"かきくけこ",s:"さしすせそ",t:"たちつてと",n:"なにぬねの",h:"はひふへほ",m:"まみむめも",r:"らりるれろ",g:"がぎぐげご",z:"ざじずぜぞ",d:"だぢづでど",b:"ばびぶべぼ",p:"ぱぴぷぺぽ"};
const T={a:"あ",i:"い",u:"う",e:"え",o:"お",ya:"や",yu:"ゆ",yo:"よ",wa:"わ",wo:"を",shi:"し",chi:"ち",tsu:"つ",fu:"ふ",ji:"じ"};
for(const c in R)[..."aiueo"].forEach((v,j)=>T[c+v]=R[c][j]);
[["ky","き"],["gy","ぎ"],["ny","に"],["hy","ひ"],["by","び"],["py","ぴ"],["my","み"],["ry","り"],["sh","し"],["sy","し"],["ch","ち"],["ty","ち"],["j","じ"],["jy","じ"],["zy","じ"],["dy","ぢ"]]
 .forEach(([p,k])=>[["a","ゃ"],["u","ゅ"],["o","ょ"]].forEach(([v,sm])=>{if(!T[p+v])T[p+v]=k+sm}));
const K={fa:"ファ",fi:"フィ",fe:"フェ",fo:"フォ",wi:"ウィ",we:"ウェ",she:"シェ",che:"チェ",je:"ジェ",ti:"ティ",di:"ディ",tu:"トゥ",du:"ドゥ",va:"ヴァ",vi:"ヴィ",vu:"ヴ",ve:"ヴェ",vo:"ヴォ"};
const toKata=h=>h.replace(/[\u3041-\u3096]/g,c=>String.fromCharCode(c.charCodeAt(0)+0x60));
const toHira=k=>k.replace(/[\u30A1-\u30F6]/g,c=>String.fromCharCode(c.charCodeAt(0)-0x60));
// a word followed by * is written in katakana (amerika* -> アメリカ); everything else is hiragana
const toKana=s=>(s||"").split(/(\s+)/).map(w=>w.length>1&&w.endsWith("*")?kana(w.slice(0,-1),true):kana(w,false)).join("");
const roDisp=s=>(s||"").replace(/\*(?=\s|$)/g,"");
function kana(s,kata){
  s=s.toLowerCase();
  s=kata?s.replace(/ā/g,"a-").replace(/ī/g,"i-").replace(/ū/g,"u-").replace(/ē/g,"e-").replace(/ō/g,"o-")
         :s.replace(/ā/g,"aa").replace(/ī/g,"ii").replace(/ū/g,"uu").replace(/ē/g,"ee").replace(/ō/g,"ou");
  let out="",i=0;
  while(i<s.length){
    const ch=s[i];
    if(i+1<s.length&&ch===s[i+1]&&/[bcdfghjkmpqrstvwxyz]/.test(ch)){out+="っ";i++;continue}
    if(ch==="t"&&s.slice(i+1,i+3)==="ch"){out+="っ";i++;continue}
    let m=null;
    for(const L of [3,2,1]){const t=s.substr(i,L);if((kata&&K[t])||T[t]){m=t;break}}
    if(m){out+=(kata&&K[m])||T[m];i+=m.length;continue}
    if(ch==="n"){out+="ん";i+=s[i+1]==="'"?2:1;continue}
    if(ch==="-"){out+="ー";i++;continue}
    out+=ch;i++;
  }
  return kata?toKata(out):out}

/* state */
function load(){
  try{const s=localStorage.getItem("jp-packs-v3");if(s)return JSON.parse(s)}catch(e){}
  try{const o=localStorage.getItem("jp-packs-v2");if(o){const p=JSON.parse(o);
    return{sel:p.sel||0,packs:p.packs.map(k=>({name:k.name,cards:k.cards.map(c=>({ro:c.ro||"",cs:c.cs||""}))}))}}}catch(e){}
  return{sel:0,packs:[{name:"Greetings",cards:mk(S)},{name:"Everyday words",cards:mk(W)}]}}
function save(){try{localStorage.setItem("jp-packs-v3",JSON.stringify(st))}catch(e){}}
let st=load(),cur=null,shown=false,view="study",typedCorrect=null;
st.mode=st.mode||"ro";st.dir=st.dir||"jp2cs";
st.typeMode=st.typeMode===true;st.answerScript=st.answerScript==="romaji"?"romaji":"kana";
if(st.dir!=="cs2jp")st.typeMode=false;
const pack=()=>st.packs[st.sel];
const sk=()=>st.dir==="cs2jp"?"s2":"s";
const valid=c=>c.ro&&(st.dir!=="cs2jp"||c.cs);

/* difficulty: each rating 1 (Easy) .. 4 (Don't know); d is a smoothed average, so weight follows recent answers */
const LV={1:["Easy","easy"],2:["Medium","medium"],3:["Hard","hard"],4:["Don't know","dk"]};
function info(c){
  const s=c[sk()];if(!s||!s.n)return["New","new",-1];
  const l=LV[Math.min(4,Math.max(1,Math.round(s.d)))];return[l[0],l[1],s.d]}
const WEIGHT={easy:1,medium:2,hard:4,dk:8};
const weight=c=>WEIGHT[info(c)[1]]||4;
const BATCH_SIZE=20;
function activeBatch(v){
  for(let start=0;start<v.length;start+=BATCH_SIZE){
    const cards=v.slice(start,start+BATCH_SIZE).filter(c=>info(c)[1]!=="easy");
    if(cards.length)return{start,cards}}
  return{start:Math.max(0,Math.ceil(v.length/BATCH_SIZE)-1)*BATCH_SIZE,cards:[]}}
function pick(){
  const batch=activeBatch(pack().cards.filter(valid));if(!batch.cards.length)return null;
  const unseen=batch.cards.filter(c=>{const s=c[sk()];return !s||!s.n});
  const pool=unseen.length?unseen:(batch.cards.length>1?batch.cards.filter(c=>c!==cur):batch.cards),w=pool.map(weight);
  let r=Math.random()*w.reduce((a,b)=>a+b,0);
  for(let i=0;i<pool.length;i++){r-=w[i];if(r<=0)return pool[i]}
  return pool[pool.length-1]}
function next(){
  cur=pick();shown=false;typedCorrect=null;
  $("typedAnswer").value="";$("typedAnswer").disabled=false;
  render();
  if(cur&&st.typeMode&&st.dir==="cs2jp")$("typedAnswer").focus()}
function grade(r){
  if(!cur)return;
  if(!shown){
    if(st.typeMode&&st.dir==="cs2jp"&&r===4){
      typedCorrect=null;shown=true;render();$("r4").focus()}
    return}
  const s=cur[sk()]||(cur[sk()]={d:r,n:0,k:[0,0,0,0]});
  s.d=s.n?0.7*r+0.3*s.d:r;s.n++;s.k[r-1]++;
  save();next()}
function normalizeTyped(s,kanaInput){
  let value=(s||"").normalize("NFKC").trim().toLowerCase().replace(/\s+/g,"");
  return kanaInput?toHira(value):value}
function checkTypedAnswer(){
  if(!cur)return;
  const kanaInput=st.answerScript==="kana";
  const expected=kanaInput?toKana(cur.ro):roDisp(cur.ro);
  typedCorrect=normalizeTyped($("typedAnswer").value,kanaInput)===normalizeTyped(expected,kanaInput);
  shown=true;render();$("r4").focus()}

function fillSel(el){el.innerHTML="";st.packs.forEach((p,i)=>{const o=document.createElement("option");o.value=i;o.textContent=p.name+" ("+p.cards.length+")";el.appendChild(o)});el.value=st.sel}
const dirText=()=>st.dir==="cs2jp"?"Česky → Japanese":"Japanese → Česky";

/* study view */
function render(){
  fillSel($("packSel"));
  ["jp","both","ro"].forEach(m=>$("m-"+m).setAttribute("aria-pressed",st.mode===m));
  $("dir").textContent=dirText();
  const rev=st.dir==="cs2jp",typing=st.typeMode&&rev;
  $("typeControls").classList.toggle("hidden",!rev);
  $("typeMode").checked=typing;
  $("displayMode").classList.toggle("hidden",typing);
  $("answerScript").classList.toggle("hidden",!typing);
  $("answerKana").setAttribute("aria-pressed",st.answerScript==="kana");
  $("answerRomaji").setAttribute("aria-pressed",st.answerScript==="romaji");
  $("typedAnswerForm").classList.toggle("hidden",!typing||!cur);
  $("typedAnswer").disabled=shown;
  $("typedAnswerForm").querySelector("button").disabled=shown;
  const v=pack().cards.filter(valid),counts={dk:0,hard:0,medium:0,easy:0,new:0};
  v.forEach(c=>counts[info(c)[1]]++);
  const batch=activeBatch(v),batchCount=Math.ceil(v.length/BATCH_SIZE);
  const batchSize=v.length?Math.min(BATCH_SIZE,v.length-batch.start):0,batchEasy=batchSize-batch.cards.length;
  const seen=v.length-counts.new,easy=counts.easy;
  $("cnt").textContent=seen+" of "+v.length+" seen · "+easy+" easy · batch "+(v.length?batch.start/BATCH_SIZE+1:0)+"/"+batchCount;
  $("pct").textContent=batchEasy+"/"+batchSize+" easy";
  const batchProgress=$("batchProgress"),batchProgressBar=$("batchProgressBar");
  batchProgressBar.style.width=(batchSize?batchEasy/batchSize*100:0)+"%";
  batchProgress.setAttribute("aria-valuemax",String(batchSize||1));
  batchProgress.setAttribute("aria-valuenow",String(batchEasy));
  batchProgress.setAttribute("aria-valuetext",batchSize?batchEasy+" of "+batchSize+" cards in the current batch rated Easy":"No cards in the current batch");
  const bar=$("bar"),distribution=[["dk","Don't know"],["hard","Hard"],["medium","Medium"],["easy","Easy"],["new","New"]];
  bar.innerHTML="";
  distribution.forEach(([key,label])=>{
    const segment=document.createElement("span");
    segment.className=key;
    segment.style.width=(v.length?counts[key]/v.length*100:0)+"%";
    segment.title=label+": "+counts[key];
    bar.appendChild(segment)});
  bar.parentElement.setAttribute("aria-label",distribution.map(([key,label])=>label+": "+counts[key]).join(", "));
  const c=$("card"),rb=document.querySelectorAll("#rate button");
  if(!cur){
    c.innerHTML='<div class="hint"></div>';
    c.firstChild.textContent=v.length?"All words in this pack are Easy!":"No cards for this direction yet. Add some under Edit packs.";
    rb.forEach(b=>b.disabled=true);return}
  c.innerHTML='<div class="small"></div><div class="front"></div><div class="ans"><div class="small"></div><div class="main"></div></div><div class="hint"></div>';
  const top=st.mode==="both"?roDisp(cur.ro):"",main=st.mode==="ro"?roDisp(cur.ro):toKana(cur.ro),an=c.children[2];
  an.className="ans"+(rev||typing?" jpans":"");
  if(typing){
    c.children[1].textContent=cur.cs;
  }else if(rev){
    c.children[1].textContent=cur.cs;
    c.children[1].classList.remove("jp");
  }else{
    c.children[0].textContent=top;
    c.children[1].textContent=main;
    c.children[1].classList.add("jp");
  }
  if(shown&&typing){
    an.children[0].textContent=typedCorrect===null?"Answer":typedCorrect?"Correct":"Not quite";
    an.children[1].textContent=st.answerScript==="kana"?toKana(cur.ro):roDisp(cur.ro);
  }else if(shown){an.children[0].textContent=rev?top:"";an.children[1].textContent=rev?main:(cur.cs||"(empty)")}
  else c.children[3].textContent=typing?"Type the Japanese answer below":"Tap or press Space to show the answer";
  rb.forEach(b=>b.disabled=!shown&&!(typing&&b.id==="r4"))}
$("card").onclick=()=>{if(!cur){next();return}if(st.typeMode&&st.dir==="cs2jp")return;shown=!shown;render()};
$("typedAnswerForm").onsubmit=e=>{e.preventDefault();checkTypedAnswer()};
$("typeMode").onchange=e=>{
  st.typeMode=e.target.checked;shown=false;typedCorrect=null;$("typedAnswer").value="";save();render();
  if(st.typeMode)$("typedAnswer").focus()};
$("answerKana").onclick=()=>setAnswerScript("kana");
$("answerRomaji").onclick=()=>setAnswerScript("romaji");
function setAnswerScript(script){
  if(st.answerScript===script)return;
  st.answerScript=script;shown=false;typedCorrect=null;$("typedAnswer").value="";save();render();
  if(st.typeMode)$("typedAnswer").focus()}
[1,2,3,4].forEach(n=>$("r"+n).onclick=()=>grade(n));
[["jp","m-jp"],["both","m-both"],["ro","m-ro"]].forEach(([m,id])=>$(id).onclick=()=>{st.mode=m;save();render()});
function flipDir(){st.dir=st.dir==="cs2jp"?"jp2cs":"cs2jp";if(st.dir!=="cs2jp")st.typeMode=false;save();if(view==="stats")renderStats();else next()}
$("dir").onclick=flipDir;$("statDir").onclick=flipDir;
$("packSel").onchange=e=>{st.sel=+e.target.value;save();next()};
document.addEventListener("keydown",e=>{
  if(view!=="study"||/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))return;
  if(e.code==="Space"){
    if(st.typeMode&&st.dir==="cs2jp")return;
    e.preventDefault();$("card").click()
  }else if(e.key==="1")grade(4);
  else if(e.key==="2")grade(3);
  else if(e.key==="3")grade(2);
  else if(e.key==="4")grade(1)});

/* statistics view */
function renderStats(){
  fillSel($("statSel"));$("statDir").textContent=dirText();
  const v=pack().cards.filter(valid),cnt={};
  $("resetAll").disabled=!pack().cards.some(c=>c.s||c.s2);
  v.forEach(c=>{const n=info(c)[0];cnt[n]=(cnt[n]||0)+1});
  $("statNote").textContent=v.length+" cards · hardest first";
  const d=$("dist"),lg=$("legend");d.innerHTML="";lg.innerHTML="";
  [["Don't know","dk"],["Hard","hard"],["Medium","medium"],["Easy","easy"],["New","new"]].forEach(([n,k])=>{
    const x=cnt[n]||0,sp=document.createElement("span");
    sp.className=k;sp.style.width=(v.length?x/v.length*100:0)+"%";sp.title=n+": "+x;d.appendChild(sp);
    const l=document.createElement("span"),dot=document.createElement("i"),t=document.createElement("span");
    l.className=k;t.style.color="var(--ink)";t.textContent=n+" "+x;l.append(dot,t);lg.appendChild(l)});
  const box=$("statRows");box.innerHTML="";
  if(!v.length){box.textContent="No cards in this pack for this direction yet.";return}
  v.map(c=>[c,info(c)]).sort((a,b)=>b[1][2]-a[1][2]).forEach(([c,[n,k]])=>{
    const r=document.createElement("div");r.className="st";
    const a=document.createElement("div"),j=document.createElement("b"),ro=document.createElement("span");
    j.textContent=toKana(c.ro);ro.className="mu";ro.textContent=" "+roDisp(c.ro);a.append(j,ro);
    const bd=document.createElement("span");bd.className="bd "+k;bd.textContent=n;
    const status=document.createElement("div");status.className="st-status";
    const reset=document.createElement("button");reset.className="btn";reset.type="button";reset.textContent="Reset";
    reset.disabled=!(c.s||c.s2);reset.title="Reset progress for this word in both directions";
    reset.setAttribute("aria-label","Reset progress for "+roDisp(c.ro));
    reset.onclick=()=>{delete c.s;delete c.s2;save();renderStats()};
    status.append(bd,reset);
    const z=document.createElement("div");z.className="mu";z.textContent=c.cs||"(no Czech yet)";
    const sn=c[sk()],se=document.createElement("div");se.className="mu";se.textContent=sn&&sn.n?"seen "+sn.n+"×":"not seen yet";
    r.append(a,status,z,se);box.appendChild(r)})}
$("statSel").onchange=e=>{st.sel=+e.target.value;save();renderStats()};
$("resetAll").onclick=()=>{
  const cards=pack().cards;
  if(!cards.some(c=>c.s||c.s2))return;
  if(!confirm("Reset all learning progress for this pack in both directions?"))return;
  cards.forEach(c=>{delete c.s;delete c.s2});
  save();renderStats()};

/* edit view */
let nameMode=null,delArmed=false,delT;
function field(ph,val,key,i){
  const inp=document.createElement("input");inp.placeholder=ph;inp.value=val||"";inp.setAttribute("aria-label",ph);
  inp.oninput=()=>{pack().cards[i][key]=inp.value;save();if(key==="ro")inp.closest(".ec").querySelector(".kp").textContent=toKana(inp.value)};return inp}
function renderEdit(){
  disarm();fillSel($("editSel"));
  const box=$("rows");box.innerHTML="";
  pack().cards.forEach((c,i)=>{
    const r=document.createElement("div");r.className="er";
    const x=document.createElement("button");x.className="btn danger";x.textContent="✕";x.setAttribute("aria-label","Remove card");
    x.onclick=()=>{pack().cards.splice(i,1);save();renderEdit()};
    r.append(field("Romaji",c.ro,"ro",i),field("Česky",c.cs,"cs",i),x);
    const w=document.createElement("div");w.className="ec";
    const kp=document.createElement("div");kp.className="kp";kp.title="Japanese preview";kp.textContent=toKana(c.ro);
    w.append(r,kp);box.appendChild(w)})}
$("editSel").onchange=e=>{st.sel=+e.target.value;save();renderEdit()};
$("addCard").onclick=()=>{pack().cards.push({ro:"",cs:""});save();renderEdit();
  const ins=$("rows").querySelectorAll(".er");ins[ins.length-1].querySelector("input").focus()};
function openName(mode,val){nameMode=mode;$("nameForm").classList.remove("hidden");$("nameInput").value=val;$("nameInput").focus();$("nameInput").select()}
function closeName(){$("nameForm").classList.add("hidden");nameMode=null}
$("nameCancel").onclick=closeName;
$("nameForm").onsubmit=e=>{e.preventDefault();const n=$("nameInput").value.trim();if(!n)return;
  if(nameMode==="new"){st.packs.push({name:n,cards:[]});st.sel=st.packs.length-1}else pack().name=n;
  save();closeName();renderEdit()};
$("newPack").onclick=()=>openName("new","");
$("renPack").onclick=()=>openName("ren",pack().name);
function disarm(){clearTimeout(delT);delArmed=false;$("delPack").textContent="Delete";$("msg").textContent=""}
$("delPack").onclick=()=>{
  if(st.packs.length<2){$("msg").textContent="Keep at least one pack.";return}
  if(!delArmed){delArmed=true;$("delPack").textContent="Tap again to delete";
    $("msg").textContent='Deleting "'+pack().name+'" removes its '+pack().cards.length+' cards.';delT=setTimeout(disarm,4000);return}
  st.packs.splice(st.sel,1);st.sel=0;save();renderEdit()};

/* import / export */
const note=t=>{$("msg").textContent=t};
const clean=c=>({ro:c.ro,cs:c.cs,s:c.s,s2:c.s2});
function dl(name,text){try{const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([text],{type:"application/json"}));a.download=name;document.body.appendChild(a);a.click();a.remove()}catch(e){}}
function doExport(all){
  const ps=all?st.packs:[pack()];
  const text=JSON.stringify({format:"flashcards",version:1,packs:ps.map(p=>({name:p.name,cards:p.cards.map(clean)}))},null,1);
  $("io").value=text;
  dl(all?"flashcards-all.json":(pack().name.replace(/[^\w-]+/g,"_")||"pack")+".json",text);
  note("Exported "+ps.length+" pack(s). If no file was saved, copy the text below.")}
function importText(t,fname){
  t=t.trim();let packs=[];
  if(!t){renderEdit();note("Paste some text or choose a file first.");return}
  try{const j=JSON.parse(t),arr=Array.isArray(j)?j:j.packs||[j];
    packs=arr.filter(p=>p&&Array.isArray(p.cards)).map(p=>({name:String(p.name||fname),
      cards:p.cards.filter(c=>c&&c.ro).map(c=>({ro:String(c.ro),cs:String(c.cs||""),s:c.s,s2:c.s2}))}))}
  catch(e){
    if (/^\s*[\[{]/.test(t)) {
      renderEdit();
      note("Invalid JSON format. Check your syntax and try again.");
      return;
    }
    const cards=t.split(/\r?\n/).map(l=>l.trim()).filter(Boolean).map(l=>{const m=l.match(/^([^\t;,]*)[\t;,](.*)$/);return m?{ro:m[1].trim(),cs:m[2].trim()}:{ro:l,cs:""}}).filter(c=>c.ro);
    if(cards.length)packs=[{name:fname,cards}]}
  if(!packs.length){renderEdit();note("Couldn't read that. Use exported JSON, or lines like: konnichiwa,dobrý den");return}
  const names=new Set(st.packs.map(p=>p.name));
  packs.forEach(p=>{let n=p.name,i=2;while(names.has(n))n=p.name+" ("+(i++)+")";names.add(n);p.name=n});
  st.sel=st.packs.length;st.packs.push(...packs);save();
  renderEdit();note("Imported "+packs.length+" pack(s), "+packs.reduce((a,p)=>a+p.cards.length,0)+" cards.")}
$("exPack").onclick=()=>doExport(false);
$("exAll").onclick=()=>doExport(true);
$("imp").onclick=()=>importText($("io").value,"Imported pack");
$("pick").onclick=()=>$("file").click();
$("file").onchange=e=>{const f=e.target.files[0];if(!f)return;const r=new FileReader();
  r.onload=()=>{$("io").value=r.result;importText(r.result,f.name.replace(/\.[^.]*$/,""))};r.readAsText(f);e.target.value=""};

/* script trainer */
const TRAINER_BASE=[
  ["あ","a"],["い","i"],["う","u"],["え","e"],["お","o"],
  ["か","ka"],["き","ki"],["く","ku"],["け","ke"],["こ","ko"],
  ["さ","sa"],["し","shi"],["す","su"],["せ","se"],["そ","so"],
  ["た","ta"],["ち","chi"],["つ","tsu"],["て","te"],["と","to"],
  ["な","na"],["に","ni"],["ぬ","nu"],["ね","ne"],["の","no"],
  ["は","ha"],["ひ","hi"],["ふ","fu"],["へ","he"],["ほ","ho"],
  ["ま","ma"],["み","mi"],["む","mu"],["め","me"],["も","mo"],
  ["や","ya"],["ゆ","yu"],["よ","yo"],
  ["ら","ra"],["り","ri"],["る","ru"],["れ","re"],["ろ","ro"],
  ["わ","wa"],["を","o"],["ん","n"]
];
const TRAINER_VOICED=[
  ["かきくけこ","g"],["さしすせそ","z"],["たちつてと","d"],
  ["はひふへほ","b"],["はひふへほ","p"]
];
const TRAINER_COMBOS=[
  ["きゃ","kya"],["きゅ","kyu"],["きょ","kyo"],
  ["しゃ","sha"],["しゅ","shu"],["しょ","sho"],
  ["ちゃ","cha"],["ちゅ","chu"],["ちょ","cho"],
  ["にゃ","nya"],["にゅ","nyu"],["にょ","nyo"],
  ["ひゃ","hya"],["ひゅ","hyu"],["ひょ","hyo"],
  ["みゃ","mya"],["みゅ","myu"],["みょ","myo"],
  ["りゃ","rya"],["りゅ","ryu"],["りょ","ryo"],
  ["ぎゃ","gya"],["ぎゅ","gyu"],["ぎょ","gyo"],
  ["じゃ","ja"],["じゅ","ju"],["じょ","jo"],
  ["びゃ","bya"],["びゅ","byu"],["びょ","byo"],
  ["ぴゃ","pya"],["ぴゅ","pyu"],["ぴょ","pyo"]
];
const TRAINER_BASIC_ROWS=[
  ["Vowels","あいうえお"],["K","かきくけこ"],["S","さしすせそ"],
  ["T","たちつてと"],["N","なにぬねの"],["H","はひふへほ"],
  ["M","まみむめも"],["Y","やゆよ"],["R","らりるれろ"],
  ["W","わを"],["N (final)","ん"]
];
const TRAINER_ROMAJI_VARIANTS={
  "し":["si"],"ち":["ti"],"つ":["tu"],"ふ":["hu"],"じ":["zi","dji"],
  "ぢ":["di","dji"],"づ":["du","dzu"],"を":["wo"],
  "しゃ":["sya"],"しゅ":["syu"],"しょ":["syo"],
  "ちゃ":["tya"],"ちゅ":["tyu"],"ちょ":["tyo"],
  "じゃ":["jya","zya","dja"],"じゅ":["jyu","zyu","dju"],"じょ":["jyo","zyo","djo"],
  "ちぇ":["tye"],"じぇ":["jye","zye","dje"]
};
function czechizeReading(s){
  return s.replace(/shi/g,"ši").replace(/chi/g,"či").replace(/tsu/g,"cu")
    .replace(/sha/g,"ša").replace(/shu/g,"šu").replace(/sho/g,"šo")
    .replace(/cha/g,"ča").replace(/chu/g,"ču").replace(/cho/g,"čo")
    .replace(/che/g,"če").replace(/je/g,"dže")
    .replace(/ji/g,"dži").replace(/ja/g,"dža").replace(/ju/g,"džu").replace(/jo/g,"džo");
}
function trainerKanaCard(q,reading,hint="",chart=null){
  const czech=czechizeReading(reading);
  const aliases=[reading,czech,...(TRAINER_ROMAJI_VARIANTS[toHira(q)]||[])];
  if(q==="を"||q==="ヲ")aliases.push("wo");
  return{q,a:czech,hint,aliases,chart};
}
function makeKanaTrainer(script){
  const convert=script==="katakana"?toKata:s=>s;
  const cards=TRAINER_BASE.map(([q,a])=>{
    const row=TRAINER_BASIC_ROWS.find(([,chars])=>chars.includes(q));
    const column=a==="n"?2:"aiueo".indexOf(a.slice(-1));
    return trainerKanaCard(convert(q),a,"Basic kana",{group:"Basic kana",row:row[0],column});
  });
  TRAINER_VOICED.forEach(([row,initial])=>{
    [...row].forEach((base,i)=>{
      let sound=initial+["a","i","u","e","o"][i];
      if(initial==="z"&&i===1)sound="ji";
      if(initial==="d"&&i===1)sound="ji";
      if(initial==="d"&&i===2)sound="zu";
      let voiced=String.fromCharCode(base.charCodeAt(0)+(initial==="p"?2:1));
      const card=trainerKanaCard(convert(voiced),sound,"Dakuten / handakuten",{
        group:"Dakuten and handakuten",row:initial.toUpperCase(),column:i
      });
      if(initial==="d"&&i===1)card.aliases.push("dji");
      if(initial==="d"&&i===2)card.aliases.push("dzu","du");
      cards.push(card);
    });
  });
  TRAINER_COMBOS.forEach(([q,a])=>cards.push(trainerKanaCard(convert(q),a,"Small ゃ / ゅ / ょ combination",{
    group:"Small-kana combinations",row:a.slice(0,-1).toUpperCase(),column:["a","u","o"].indexOf(a.slice(-1))
  })));
  if(script==="hiragana"){
    const extras=[
      {q:"は",a:"wa",hint:"Particle (topic marker)",aliases:["wa"]},
      {q:"へ",a:"e",hint:"Particle (direction)",aliases:["e"]},
      {q:"を",a:"o",hint:"Particle (object marker)",aliases:["o","wo"]},
      {q:"おはよう",a:"ohajó",hint:"Good morning · long vowel",aliases:["ohajou","ohayou","ohajó"]},
      {q:"どようび",a:"dojóbi",hint:"Saturday · long vowel",aliases:["doyoubi","dojóbi"]},
      {q:"がっこう",a:"gakkó",hint:"School · small っ doubles the next consonant",aliases:["gakkou","gakkó"]},
      {q:"いらっしゃいませ",a:"iraššaimase",hint:"Welcome · small っ doubles the next consonant",aliases:["irasshaimase","iraššaimase"]}
    ];
    extras.forEach((card,index)=>{
      const group=index<3?"Particles":"Words and sound rules";
      card.chart={group,row:Math.floor((index<3?index:index-3)/4),column:(index<3?index:index-3)%4};
    });
    cards.push(...extras);
  }else{
    const foreign=[
      ["ティ","ti"],["フィ","fi"],["チェ","che"],["ジェ","je"],["ウィ","wi"],["ウェ","we"],
      ["ヴァ","va"],["ヴィ","vi"],["ヴ","vu"],["ヴェ","ve"],["ヴォ","vo"]
    ].map(([q,a],index)=>trainerKanaCard(q,a,"Foreign-sound combination",{
      group:"Foreign-sound combinations",row:Math.floor(index/4),column:index%4
    }));
    cards.push(...foreign,
      {q:"ジュース",a:"džúsu",hint:"Juice · long vowel mark ー",aliases:["juusu","jūsu","džūsu","džúsu"]},
      {q:"スポーツ",a:"supócu",hint:"Sports · long vowel mark ー",aliases:["supootsu","supōtsu","supócu"]}
    );
    cards.slice(-2).forEach((card,index)=>{
      card.chart={group:"Long vowels",row:0,column:index};
    });
  }
  return cards;
}
const TRAINER_KANJI_GROUP_COUNTS={};
const TRAINER_KANJI=[
  ["一","ichi","1",["ichi"]],["二","ni","2",["ni"]],["三","san","3",["san"]],
  ["四","ši","4",["shi","yon"]],["五","go","5",["go"]],["六","roku","6",["roku"]],
  ["七","šiči","7",["shichi","nana","šiči"]],["八","hači","8",["hachi"]],["九","kjú","9",["kyuu","kyū","ku"]],
  ["十","džú","10",["juu","jū","ju"]],
  ["一人","hitori","1 person",["hitori"]],["二人","futari","2 people",["futari"]],
  ["三人","sannin","3 people",["sannin"]],["四人","jonin","4 people",["yonin","jonin"]],
  ["五人","gonin","5 people",["gonin"]],["六人","rokunin","6 people",["rokunin"]],
  ["七人","šičinin","7 people",["shichinin"]],["八人","hačinin","8 people",["hachinin"]],
  ["九人","kjúnin","9 people",["kyuunin","kyūnin"]],["十人","džúnin","10 people",["juunin","jūnin","džúnin"]],
  ["一日","cuitachi","1st day of the month",["tsuitachi"]],
  ["二日","fucuka","2nd day of the month",["futsuka"]],
  ["三日","mikka","3rd day of the month",["mikka"]],
  ["四日","jokka","4th day of the month",["yokka"]],
  ["五日","icuka","5th day of the month",["itsuka"]],
  ["六日","muika","6th day of the month",["muika"]],
  ["七日","nanoka","7th day of the month",["nanoka"]],
  ["八日","jóka","8th day of the month",["youka","yōka"]],
  ["九日","kokonoka","9th day of the month",["kokonoka"]],
  ["十日","tóka","10th day of the month",["tooka","tōka"]],
  ["二十日","hacuka","20th day of the month",["hatsuka"]],
  ["二十六日","nidžúrokuniči","26th day of the month",["nijuu roku nichi","nijuurokunichi","nijūrokunichi"]]
].map(([q,a,hint,aliases])=>{
  const group=q.endsWith("人")?"People":q.endsWith("日")?"Days of the month":"Numbers";
  const index=TRAINER_KANJI_GROUP_COUNTS[group]||0;
  TRAINER_KANJI_GROUP_COUNTS[group]=index+1;
  return{q,a,hint,aliases,chart:{group,row:Math.floor(index/5),column:index%5}};
});
let trainerMode="choice",trainerCurrent=null,trainerAnswered=false;
const TRAINER_PROGRESS_KEY="jp-script-trainer-known-v1";
const TRAINER_PRACTICE_KEY="jp-script-trainer-practice-v1";
function loadTrainerKnown(){
  let saved={};
  try{saved=JSON.parse(localStorage.getItem(TRAINER_PROGRESS_KEY)||"{}")}catch(e){}
  return{
    hiragana:new Set(saved&&Array.isArray(saved.hiragana)?saved.hiragana:[]),
    katakana:new Set(saved&&Array.isArray(saved.katakana)?saved.katakana:[]),
    kanji:new Set(saved&&Array.isArray(saved.kanji)?saved.kanji:[])
  };
}
const trainerKnown=loadTrainerKnown();
function loadTrainerExcluded(){
  let saved={};
  try{saved=JSON.parse(localStorage.getItem(TRAINER_PRACTICE_KEY)||"{}")}catch(e){}
  return{
    hiragana:new Set(saved&&Array.isArray(saved.hiragana)?saved.hiragana:[]),
    katakana:new Set(saved&&Array.isArray(saved.katakana)?saved.katakana:[]),
    kanji:new Set(saved&&Array.isArray(saved.kanji)?saved.kanji:[])
  };
}
const trainerExcluded=loadTrainerExcluded();
function trainerCardKey(set,card){return set+"|"+card.q+"|"+(card.hint||"")}
function saveTrainerKnown(){
  try{
    localStorage.setItem(TRAINER_PROGRESS_KEY,JSON.stringify({
      hiragana:[...trainerKnown.hiragana],katakana:[...trainerKnown.katakana],kanji:[...trainerKnown.kanji]
    }));
  }catch(e){}
}
function saveTrainerExcluded(){
  try{
    localStorage.setItem(TRAINER_PRACTICE_KEY,JSON.stringify({
      hiragana:[...trainerExcluded.hiragana],katakana:[...trainerExcluded.katakana],kanji:[...trainerExcluded.kanji]
    }));
  }catch(e){}
}
function trainerIsEnabled(set,card){return!trainerExcluded[set].has(trainerCardKey(set,card))}
function trainerSetCards(){
  const set=$("trainerSet").value;
  return set==="kanji"?TRAINER_KANJI:makeKanaTrainer(set);
}
function updateTrainerCount(cards){
  const set=$("trainerSet").value;
  const enabled=cards.filter(card=>trainerIsEnabled(set,card));
  const learned=enabled.filter(card=>trainerKnown[set].has(trainerCardKey(set,card))).length;
  $("trainerCount").textContent=(enabled.length-learned)+" to learn · "+learned+" known · "+
    (cards.length-enabled.length)+" excluded · "+
    (trainerMode==="choice"?"choose the reading":"type the reading");
  $("trainerReset").disabled=trainerKnown[set].size===0;
}
function trainerChartCell(card,set){
  const td=document.createElement("td");
  if(!card)return td;
  const key=trainerCardKey(set,card),learned=trainerKnown[set].has(key),enabled=trainerIsEnabled(set,card);
  const cell=document.createElement("div"),glyph=document.createElement("span");
  const reading=document.createElement("span"),toggle=document.createElement("input");
  cell.className="chart-cell"+(learned?" learned":"")+(enabled?"":" excluded");
  glyph.className="chart-glyph";glyph.textContent=card.q;
  reading.className="chart-reading";reading.textContent=card.a;
  toggle.className="chart-toggle";toggle.type="checkbox";toggle.checked=enabled;
  toggle.setAttribute("aria-label","Include "+card.q+" in practice");
  toggle.onchange=()=>{
    if(toggle.checked)trainerExcluded[set].delete(key);
    else trainerExcluded[set].add(key);
    saveTrainerExcluded();
    const currentKey=trainerCurrent&&trainerCardKey(set,trainerCurrent);
    renderTrainerTable();
    if(!toggle.checked&&currentKey===key||!trainerCurrent)nextTrainerQuestion();
    else updateTrainerCount(trainerSetCards());
  };
  cell.append(glyph,reading,toggle);
  td.appendChild(cell);
  return td;
}
function addTrainerChartSection(container,set,title,columns,rows,withRowLabels){
  if(!rows.length)return;
  const section=document.createElement("section"),heading=document.createElement("h3");
  const scroll=document.createElement("div"),table=document.createElement("table");
  const thead=document.createElement("thead"),headRow=document.createElement("tr"),body=document.createElement("tbody");
  section.className="trainer-chart-group";
  heading.textContent=title;
  scroll.className="trainer-chart-scroll";
  table.className="trainer-chart"+(withRowLabels?" row-headed":"");
  if(withRowLabels||columns.some(Boolean)){
    if(withRowLabels){
      const corner=document.createElement("th");
      corner.scope="col";headRow.appendChild(corner);
    }
    columns.forEach(label=>{
      const th=document.createElement("th");th.scope="col";th.textContent=label;headRow.appendChild(th);
    });
    thead.appendChild(headRow);
  }
  rows.forEach(({label,cards})=>{
    const row=document.createElement("tr");
    if(withRowLabels){
      const th=document.createElement("th");th.scope="row";th.textContent=label;row.appendChild(th);
    }
    cards.forEach(card=>row.appendChild(trainerChartCell(card,set)));
    body.appendChild(row);
  });
  if(thead.firstChild)table.appendChild(thead);
  table.appendChild(body);scroll.appendChild(table);section.append(heading,scroll);container.appendChild(section);
}
function trainerFlatRows(cards,width){
  const rows=[];
  for(let i=0;i<cards.length;i+=width){
    rows.push({label:"",cards:cards.slice(i,i+width)});
  }
  if(rows.length&&rows[rows.length-1].cards.length<width){
    rows[rows.length-1].cards.push(...Array(width-rows[rows.length-1].cards.length).fill(null));
  }
  return rows;
}
function renderTrainerTable(){
  const set=$("trainerSet").value,cards=trainerSetCards(),chart=$("trainerChart");
  const enabled=cards.filter(card=>trainerIsEnabled(set,card));
  const learned=cards.filter(card=>trainerKnown[set].has(trainerCardKey(set,card))).length;
  chart.innerHTML="";
  $("trainerListTitle").textContent=$("trainerSet").selectedOptions[0].text+" chart · "+
    learned+" learned · "+enabled.length+" active";
  if(set==="kanji"){
    ["Numbers","People","Days of the month"].forEach(group=>{
      const members=cards.filter(card=>card.chart.group===group);
      addTrainerChartSection(chart,set,group,["","","","",""],trainerFlatRows(members,5),false);
    });
    return;
  }
  const basicRows=TRAINER_BASIC_ROWS.map(([label])=>({
    label,
    cards:Array.from({length:5},(_,column)=>cards.find(card=>
      card.chart.group==="Basic kana"&&card.chart.row===label&&card.chart.column===column)||null)
  }));
  addTrainerChartSection(chart,set,"Basic gojūon chart",["a","i","u","e","o"],basicRows,true);
  const voicedRows=["G","Z","D","B","P"].map(label=>({
    label,cards:Array.from({length:5},(_,column)=>cards.find(card=>
      card.chart.group==="Dakuten and handakuten"&&card.chart.row===label&&card.chart.column===column)||null)
  }));
  addTrainerChartSection(chart,set,"Dakuten and handakuten",["a","i","u","e","o"],voicedRows,true);
  const comboRows=["KY","SH","CH","NY","HY","MY","RY","GY","J","BY","PY"].map(label=>({
    label,cards:Array.from({length:3},(_,column)=>cards.find(card=>
      card.chart.group==="Small-kana combinations"&&card.chart.row===label&&card.chart.column===column)||null)
  }));
  addTrainerChartSection(chart,set,"Small-kana combinations",["a","u","o"],comboRows,true);
  const extraGroups=set==="hiragana"
    ?["Particles","Words and sound rules"]
    :["Foreign-sound combinations","Long vowels"];
  extraGroups.forEach(group=>{
    const members=cards.filter(card=>card.chart.group===group);
    addTrainerChartSection(chart,set,group,["","","",""],trainerFlatRows(members,4),false);
  });
}
function trainerFeedback(correct){
  trainerAnswered=true;
  $("trainerFeedback").className="trainer-feedback "+(correct?"correct":"incorrect");
  const set=$("trainerSet").value,hint=set==="kanji"?"":trainerCurrent.hint;
  $("trainerFeedback").textContent=(correct?"Correct! ":"Not quite. ")+trainerCurrent.a+
    (hint?" · "+hint:"");
  if(correct){
    trainerKnown[set].add(trainerCardKey(set,trainerCurrent));
    saveTrainerKnown();
    updateTrainerCount(trainerSetCards());
    renderTrainerTable();
  }
  $("trainerNext").classList.remove("hidden");
  $("trainerChoices").querySelectorAll("button").forEach(button=>button.disabled=true);
  $("trainerAnswer").disabled=true;
  $("trainerAnswerForm").querySelector("button").disabled=true;
}
function nextTrainerQuestion(){
  const set=$("trainerSet").value,cards=trainerSetCards();
  const enabled=cards.filter(card=>trainerIsEnabled(set,card));
  const available=enabled.filter(card=>!trainerKnown[set].has(trainerCardKey(set,card)));
  const previous=trainerCurrent&&trainerCardKey(set,trainerCurrent);
  const pool=available.filter(card=>trainerCardKey(set,card)!==previous);
  const choicesPool=pool.length?pool:available;
  trainerCurrent=choicesPool.length?choicesPool[Math.floor(Math.random()*choicesPool.length)]:null;
  trainerAnswered=false;
  $("trainerChoices").innerHTML="";
  $("trainerFeedback").className="trainer-feedback";
  $("trainerNext").classList.add("hidden");
  if(!trainerCurrent){
    const allLearned=enabled.length>0;
    $("trainerPrompt").textContent=allLearned?"All learned!":"No prompts selected";
    $("trainerHint").textContent=allLearned?"You know every enabled prompt in this set.":"Enable prompts in the practice list below.";
    $("trainerFeedback").textContent="";
    $("trainerCount").textContent=allLearned?enabled.length+" active prompts · all known":
      "0 active prompts · "+(cards.length-enabled.length)+" excluded";
    $("trainerReset").disabled=trainerKnown[set].size===0;
    $("trainerAnswerForm").classList.add("hidden");
    $("trainerChoices").classList.add("hidden");
    return;
  }
  $("trainerPrompt").textContent=trainerCurrent.q;
  $("trainerHint").textContent=set==="kanji"?"":trainerCurrent.hint;
  updateTrainerCount(cards);
  $("trainerFeedback").textContent="";
  $("trainerAnswer").value="";
  $("trainerAnswer").disabled=false;
  $("trainerAnswerForm").querySelector("button").disabled=false;
  $("trainerAnswerForm").classList.toggle("hidden",trainerMode!=="typing");
  $("trainerChoices").classList.toggle("hidden",trainerMode!=="choice");
  const choices=$("trainerChoices");
  if(trainerMode==="choice"){
    const options=[trainerCurrent.a];
    const distractorSource=enabled.length>=4?enabled:cards;
    const distractors=distractorSource.filter(c=>c.a!==trainerCurrent.a);
    while(options.length<4&&distractors.length){
      const index=Math.floor(Math.random()*distractors.length);
      const option=distractors.splice(index,1)[0].a;
      if(!options.includes(option))options.push(option);
    }
    for(let i=options.length-1;i>0;i--){
      const j=Math.floor(Math.random()*(i+1));[options[i],options[j]]=[options[j],options[i]];
    }
    $("trainerChoice").textContent="Choose 1 of "+options.length;
    options.forEach(option=>{
      const button=document.createElement("button");
      button.type="button";button.textContent=option;
      button.onclick=()=>{
        choices.querySelectorAll("button").forEach(item=>{
          if(item.textContent===trainerCurrent.a)item.classList.add("correct");
          else if(item===button)item.classList.add("incorrect");
        });
        trainerFeedback(option===trainerCurrent.a);
      };
      choices.appendChild(button);
    });
  }else{
    $("trainerChoice").textContent="Choose 1 of 4";
    $("trainerAnswer").focus();
  }
}
$("trainerSet").onchange=nextTrainerQuestion;
$("trainerSet").addEventListener("change",renderTrainerTable);
$("trainerChoice").onclick=()=>{
  if(trainerMode==="choice")return;
  trainerMode="choice";$("trainerChoice").setAttribute("aria-pressed","true");
  $("trainerTyping").setAttribute("aria-pressed","false");nextTrainerQuestion();
};
$("trainerTyping").onclick=()=>{
  if(trainerMode==="typing")return;
  trainerMode="typing";$("trainerChoice").setAttribute("aria-pressed","false");
  $("trainerTyping").setAttribute("aria-pressed","true");nextTrainerQuestion();
};
$("trainerReset").onclick=()=>{
  const set=$("trainerSet").value;
  if(!trainerKnown[set].size)return;
  if(!confirm("Reset learned "+$("trainerSet").selectedOptions[0].text+" prompts?"))return;
  trainerKnown[set].clear();saveTrainerKnown();trainerCurrent=null;nextTrainerQuestion();renderTrainerTable();
};
$("trainerAnswerForm").onsubmit=e=>{
  e.preventDefault();
  if(!trainerCurrent||trainerAnswered)return;
  const accepted=[trainerCurrent.a,...trainerCurrent.aliases].map(value=>value.normalize("NFKC").trim().toLowerCase());
  const answer=$("trainerAnswer").value.normalize("NFKC").trim().toLowerCase();
  const correct=accepted.includes(answer);
  trainerFeedback(correct);
  if(correct)nextTrainerQuestion();
};
$("trainerNext").onclick=nextTrainerQuestion;

/* navigation */
function show(v){
  view=v;["study","edit","stats","trainer"].forEach(x=>$(x).classList.toggle("hidden",x!==v));
  $("bTrainer").textContent=v==="trainer"?"Back to study":"Script trainer";
  $("bStats").textContent=v==="stats"?"Back to study":"Statistics";
  $("bEdit").textContent=v==="edit"?"Back to study":"Edit packs";
  if(v==="edit")renderEdit();else if(v==="stats")renderStats();else if(v==="trainer"){nextTrainerQuestion();renderTrainerTable()}else next()}
$("bTrainer").onclick=()=>show(view==="trainer"?"study":"trainer");
$("bStats").onclick=()=>show(view==="stats"?"study":"stats");
$("bEdit").onclick=()=>show(view==="edit"?"study":"edit");
next();
