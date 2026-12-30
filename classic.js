/**
 * The first Sankey of the dashboard, one column for each level, kept as a style to choose beside the newer ones.
 * index.html passes in the helpers and draws the table of numbers under it. V is the same description that the other styles get.
 */
window.Classic=D=>{
const{$,el,ic,ink,pct,money,asPct}=D;
function build(depth,at,{use,lim,name,left,hue}){
 const mk=(name,path,col,color)=>({name,path,col,color,val:0,kids:[]}),pool=at.length?mk(at.at(-1),['pool',...at].join('\u0001'),2,hue(at[0])):mk(name,'pool',2,'var(--ink)'),src=mk('','',2);
 const kid=(p,name,col,color)=>{const path=p.path+'\u0001'+name;let k=p.kids.find(x=>x.path===path);if(!k)p.kids.push(k=mk(name,path,col,color));return k};
 let inc=0,out=0;
 for(const r of use){
  if(r.inc){const w=kid(src,r.who,1,'var(--k-inc)');inc+=r.ded?-r.a:r.a;if(r.ded){(w.cut??=[]).push(r);continue}w.val+=r.a;kid(w,r.path[0]||'Income',0,'var(--k-inc)').val+=r.a}
  else{out+=r.a;if(!at.every((p,i)=>r.path[i]===p))continue;if(at.length)pool.val+=r.a;
   const p=r.path.slice(at.length,lim);let n=pool;p.slice(0,depth).forEach((s,i)=>{n=kid(n,s,3+i,hue(r.path[0]));n.val+=r.a;if(p.length>depth)n.more=true})}}
 for(const w of src.kids)if(w.cut){w.gross=w.val;w.less=w.cut.reduce((t,r)=>t+r.a,0);w.val=Math.max(0,w.val-w.less)}
 const gap=Math.round((inc-out)*100)/100;
 if(at.length)return{pool,src:mk('','',2),inc,out,gap};
 if(gap>0){const u=kid(pool,'\u0002',3,'var(--in)');u.name=left;u.val=gap}
 if(gap<0){const s=kid(src,'\u0002',1,'var(--bad)');s.name='Shortfall';s.val=-gap}
 pool.val=src.val=Math.max(inc,out,0);return{pool,src,inc,out,gap}}
const widths=new Map();
function wide(s,f='600 13px'){const k=f+s;let w=widths.get(k);if(w===undefined)widths.set(k,w=D.wide(s,f));return w}
function fit(s,w){if(wide(s)<=w)return s;while(s&&wide(s+'…')>w)s=s.slice(0,-1);return s.trimEnd()+'…'}
// ways to lay out the diagram, from roomy to compact. The first that fits the screen is used, and levels are left out only when none does.
const ROOMY={gap:26,leaf:210,name:170,bar:12,icons:true},TIGHT={...ROOMY,gap:9,tight:true},SNUG={...TIGHT,gap:7,leaf:150,name:110,icons:false},STACK={...SNUG,stack:true},
 PHONE={...SNUG,gap:12,leaf:120,name:90,bar:8,slim:true},PHONE2={...PHONE,leaf:112,stack:true};
// V.view.zoom is the part of the budget to look inside, [] for all of it
function sankey(V){
 const{lim,iconOf}=V,full=build(lim,[],V),{inc,out,gap}=full,part=inc||out,val=v=>asPct()&&part?pct(v,part):money(v);let focus=V.view.zoom;widths.clear();
 const svg=el('svg',{class:'classic',role:'group','aria-label':'Sankey'});V.box.replaceChildren(svg);
 const all=[],PAD=8;let pool,src,K,o,NW;
 const prep=n=>{n.has=n.kids.length>0||n.more;n.kids.forEach(prep)};
 while(focus.length&&!V.use.some(r=>!r.inc&&r.path.length>focus.length&&focus.length<lim&&focus.every((p,i)=>r.path[i]===p)))focus=focus.slice(0,-1);V.view.zoom=focus;
 // everything that is not broken down further lines up in one list on the right, whatever its level
 let list;const deep=n=>{if(n.kids.length)list=Math.max(list,n.col+1);n.kids.forEach(deep)};
 const label=n=>{n.leaf=n.col>2&&!n.kids.length;if(n.leaf)n.col=list;n.h=Math.max(1.5,(n.gross??n.val)*K);n.icon=n===pool?V.icons[2]:n.path.includes('\u0002')?(gap<0?'triangle-alert':'coins'):n.top&&n.col>2?iconOf(n.name):n.col===1?V.icons[1]:n.col===0?V.icons[0]:'';
  n.t=fit((n===pool&&o.tight&&!focus.length?V.short:n.name)+(n.less&&!o.slim?V.gross:''),n.leaf?o.leaf:o.name);n.bare=n===pool&&o.slim&&!focus.length;if(!o.icons&&!n.leaf)n.icon='';n.v=val(n.gross??n.val);n.mid=!n.leaf&&n.col<3&&n.h>=54&&!(o.slim&&n.col<2);n.two=o.tight&&!n.leaf&&!n.mid;const i=n.icon?22:0;
  n.w=n.bare?0:n.leaf?i+(o.stack?Math.max(wide(n.t),wide(n.v)):wide(n.t)+(o.slim?10:24)+wide(n.v)):n.two?i+Math.max(wide(n.t),wide(n.v))+10:n.mid?Math.max(i+wide(n.t),wide(n.v,'600 17px'))+2*PAD:i+wide(n.t)+6+wide(n.v)+2*PAD;n.kids.forEach(label)};
 const lay=(depth,mode)=>{({pool,src}=build(depth,focus,V));o=mode;NW=o.bar;K=pool.val?560/pool.val:0;list=3;prep(pool);deep(pool);pool.kids.forEach(k=>k.top=!focus.length);if(o.slim)src.kids.forEach(w=>w.kids=[]);
 label(pool);src.kids.forEach(label);
 const L=Array(list+1).fill(0),R=Array(list+1).fill(0),reach=n=>{if(n.bare)R[n.col]=NW;else if(n.mid){L[n.col]=Math.max(L[n.col],(n.w-NW)/2);R[n.col]=Math.max(R[n.col],(n.w+NW)/2)}else R[n.col]=Math.max(R[n.col],NW+(n.leaf?10:4)+n.w);n.kids.forEach(reach)};
 reach(pool);src.kids.forEach(reach);
 const X=[L[0]+2];for(let c=1;c<=list;c++)X[c]=X[c-1]+R[c-1]+(R[c-1]?o.gap:0)+L[c];return{R,X,depth,need:X[list]+R[list]+4}};
 const lastW=V.view.w,most=Math.max(1,lim-focus.length),tries=[[most,ROOMY]];
 for(let d=most;d>=Math.min(2,most);d--)tries.push([d,TIGHT],[d,SNUG],[d,STACK]);for(let d=most;d;d--)tries.push([d,PHONE],[d,PHONE2]);
 let fitd;for(const t of tries){fitd=lay(...t);if(fitd.need<=lastW)break}
 const{R,X,need}=fitd,c0=R.findIndex(Boolean);inside(pool,fitd.depth<most,V);
 const W=Math.max(lastW,need),room=W-need,wider=o.stack?0:Math.min(room,110);R[list]+=wider;X.forEach((x,c)=>X[c]=x+(room-wider)*Math.max(0,c-c0)/(list-c0));
 const space=n=>n===pool?14:n.col<3?16:4;
 const ext=n=>{n.sum=n.kids.reduce((s,k)=>s+ext(k),0)+space(n)*Math.max(0,n.kids.length-1);return n.ext=Math.max(n.h,n.leaf?(o.stack?36:20):n.two?42:26,n.sum)};
 src.h=pool.h;const cuts=src.kids.filter(w=>w.less),CUT=c=>Math.max(1.5,c.less*K),lo=cuts.length>1?cuts.at(-1):null,hi=cuts.filter(c=>c!==lo);
 const body=Math.max(ext(pool),ext(src));
 const rules=[],place=(n,y)=>{n.x=X[n.col];n.y=y+(n.ext-n.h)/2;let ky=y+(n.ext-n.sum)/2,o=n.y;n.kids.forEach((k,i)=>{if(n===pool&&i)rules.push(ky-7);place(k,ky);ky+=k.ext+space(n);k.po=o;o+=k.h;k.p=n});if(n!==src)all.push(n)};
 place(pool,6+(body-pool.ext)/2);place(src,6+(body-src.ext)/2);
 // each earner's bar is pay before deductions; what is taken off ends in a grey stub, the rest reaches the household budget
 {let o=pool.y;for(const w of src.kids){w.po=o;w.net=w.less?w.val*K:w.h;o+=w.net;w.from=w.less&&w!==lo?w.h-w.net:0}
 let up=Math.min(pool.y,...src.kids.map(w=>w.y));for(const c of hi){up-=44+CUT(c);c.cy=up;up-=10}if(lo)lo.cy=Math.max(pool.y+pool.h,...src.kids.map(w=>w.y+w.h))+44}
 const y0=Math.min(0,...hi.map(c=>c.cy-40)),y1=Math.max(body+12,lo?lo.cy+CUT(lo)+40:0),H=y1-y0+(focus.length?0:48);svg.setAttribute('width',lastW);svg.setAttribute('height',H*lastW/W);svg.setAttribute('viewBox',`0 ${y0} ${W} ${H}`);svg.replaceChildren();svg.classList.remove('dim');
 const links=[],gl=el('g'),gn=el('g');
 for(const n of all){if(!n.p)continue;const left=n.p===src||n.col<2,a=left?n:n.p,b=left?n.p:n,x0=a.x+NW,x2=b.x,x1=left?x2:Math.min(x2,Math.max(X[a.col+1],x0+60)),ht=n.net??n.h,y0=left?n.y+(n.from||0):n.po,y1=left?n.po:n.y,c=(x0+x1)/2;
  const e=el('path',{class:'l',fill:n.color,d:`M${x0},${y0}C${c},${y0} ${c},${y1} ${x1},${y1}H${x2}V${y1+ht}H${x1}C${c},${y1+ht} ${c},${y0+ht} ${x0},${y0+ht}Z`});
  links.push([n,e]);gl.append(e);hover(e,n);if(!n.path.includes('\u0002'))e.addEventListener('click',()=>pick(n));else e.style.cursor='default'}
 const isUnder=(n,a)=>{for(;n;n=n.p)if(n===a)return true;return false};
 function hover(e,n){
  const show=ev=>{if(ev.pointerType==='touch')return;const on=x=>n===pool||isUnder(x,n)||isUnder(n,x);links.forEach(([x,l])=>l.classList.toggle('on',on(x)));svg.classList.add('dim');
   const t=$('tip'),b=document.createElement('b');b.textContent=money(n.gross??n.val);t.replaceChildren(b,trail(n)+(n.less?` · ${money(n.val)} ${V.after}`:inc>0?` · ${pct(n.val,inc)} of income`:''));t.style.display='block';
   const r=e.getBoundingClientRect(),x=ev.clientX??r.left,y=ev.clientY??r.top;t.style.left=Math.max(8,Math.min(x+14,innerWidth-t.offsetWidth-8))+'px';t.style.top=(y+t.offsetHeight+24>innerHeight?y-t.offsetHeight-12:y+16)+'px'};
  const hide=()=>{svg.classList.remove('dim');$('tip').style.display='none'};
  e.addEventListener('pointermove',show);e.addEventListener('pointerleave',hide);e.addEventListener('focus',()=>show({}));e.addEventListener('blur',hide)}
 for(const w of cuts){const t=CUT(w),x0=w.x+NW,x1=pool.x-20,c=(x0+x1)/2,y0=w===lo?w.y+w.h-t:w.y,y1=w.cy,d={name:w.name+' › '+V.cut,val:w.less,p:null,path:'cut',kids:[],col:1},g=el('g',{class:'n k',tabindex:0,role:'button','aria-label':`${w.name}, ${V.cut.toLowerCase()}, ${money(w.less)}`});
  const v=val(w.less),tw=Math.max(wide(V.cut),wide(v)),e=el('path',{class:'l',fill:'var(--in)',d:`M${x0},${y0}C${c},${y0} ${c},${y1} ${x1},${y1}V${y1+t}C${c},${y1+t} ${c},${y0+t} ${x0},${y0+t}Z`}),ly=w===lo?y1+t+17:y1-24;
  gl.append(e);g.append(el('rect',{x:x1,y:y1,width:NW,height:t,fill:'var(--in)'}),el('rect',{class:'hit',x:x1+NW-tw-4,y:Math.min(y1,ly-14),width:tw+8,height:t+38,fill:'transparent'}),el('text',{x:x1+NW,y:ly,class:'b','text-anchor':'end'},V.cut),el('text',{x:x1+NW,y:ly+16,class:'b','text-anchor':'end',style:'fill:var(--soft)'},v));
  const go=()=>{$('tip').style.display='none';V.pickCut(w.path.split('\u0001')[1])};hover(g,d);hover(e,d);e.addEventListener('click',go);g.addEventListener('click',go);g.addEventListener('keydown',k=>{if(k.key==='Enter'||k.key===' '){k.preventDefault();go()}});gn.append(g)}
 if(!focus.length){const y=y1+20,end=X[list]+R[list],v=gap>0?'+'+val(gap):val(gap),room=t=>end-wide(t,'600 16px')-wide(v,'600 17px')-16,say=V.balance[room(V.balance[0])<0?1:0],x=Math.max(0,Math.min(room(say),Math.max(X[2]+40,end-330))),c=gap<0?'var(--bad)':ink('var(--k-inc)');gn.append(el('line',{x1:x,x2:end,y1:y-14,y2:y-14,stroke:c,'stroke-width':1.5}),el('text',{x,y:y+10,style:'font-size:16px;font-weight:600'},say),el('text',{x:end,y:y+10,'text-anchor':'end',class:'big',style:`fill:${c}`},v))}
 all.sort((a,b)=>a.col-b.col||a.y-b.y);
 for(const n of all){const can=(n!==pool||focus.length>0)&&!n.path.includes('\u0002'),g=el('g',{class:'n'+(can?' k':''),tabindex:0,role:can?'button':'img','aria-label':`${trail(n)}, ${money(n.gross??n.val)}`});
  const mid=n.y+n.h/2,rt=n.x+NW,T=(x,y,t,a={})=>g.append(el('text',{x,y,...a},t)),I=(x,y)=>{if(n.icon)g.append(el('use',{href:'#i-'+n.icon,x,y,width:17,height:17,class:'i',style:`color:${ink(n.color)}`}))},i=n.icon?22:0;
  g.append(el('rect',{x:n.x,y:n.y,width:NW,height:n.h,fill:n.color}));
  if(n===pool&&gap<0&&!focus.length)g.append(el('rect',{x:n.x,y:n.y+inc*K,width:NW,height:-gap*K,fill:'var(--bad)'}));
  if(n.bare)g.append(el('rect',{class:'hit',x:n.x-6,y:n.y,width:NW+12,height:n.h,fill:'transparent'}));
  else if(n.leaf){const end=n.x+R[list],up=o.stack?8:0;g.append(el('rect',{class:'hit',x:n.x,y:mid-n.ext/2,width:end-n.x,height:n.ext,fill:'transparent'}));I(rt+10,mid-9-up);T(rt+10+i,mid+4.5-up,n.t,{class:i?'b':''});T(up?rt+10+i:end,mid+4.5+up,n.v,{class:'b','text-anchor':up?'start':'end',style:`fill:${ink(n.color)}`})}
  else if(n.mid){const x=n.x+NW/2-n.w/2,tw=i+wide(n.t),tx=n.x+NW/2-tw/2;g.append(el('rect',{class:'pill hit',x,y:mid-24,width:n.w,height:48,rx:6}));I(tx,mid-19);T(tx+i,mid-5,n.t,{class:'b'});T(n.x+NW/2,mid+16,n.v,{class:'big','text-anchor':'middle',style:`fill:${ink(n.color)}`})}
  else if(n.two){const x=rt+3;g.append(el('rect',{class:'pill hit',x,y:mid-19,width:n.w,height:38,rx:5}));I(x+5,mid-17);T(x+5+i,mid-4,n.t,{class:'b'});T(x+5+i,mid+13,n.v,{class:'b',style:`fill:${ink(n.color)}`})}
  else{const x=rt+4;g.append(el('rect',{class:'pill hit',x,y:mid-11.5,width:n.w,height:23,rx:5}));I(x+PAD,mid-9);T(x+PAD+i,mid+4.5,n.t,{class:'b'});T(x+PAD+i+wide(n.t)+6,mid+4.5,n.v,{class:'b',style:`fill:${ink(n.color)}`})}
  hover(g,n);
  if(can){const go=()=>pick(n);
   g.dataset.p=n.path;g.addEventListener('click',go);g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();go()}})}
  gn.append(g)}
 rules.forEach(y=>gn.append(el('line',{class:'rule',x1:X[list]+NW+10,x2:X[list]+R[list],y1:y,y2:y})));svg.append(gl,gn);
 function pick(n){$('tip').style.display='none';V.pick(n)}
 function trail(n){return n.path.split('\u0001').slice(1).map(x=>x==='\u0002'?n.name:x).join(' › ')||n.name}}
// when the screen is too narrow for every level, buttons above the diagram open one part of it at a time
function inside(pool,cut,V){
 const focus=V.view.zoom,iconFor=V.iconOf;
 const go=(t,at,icon,here)=>{const b=document.createElement('button');if(icon)b.append(ic(icon));b.append(t);if(here)b.setAttribute('aria-current','true');b.type='button';b.onclick=()=>{V.view.zoom=at;V.redraw();V.look.querySelector('[aria-current]')?.focus()};return b};
 const next=cut?pool.kids.filter(k=>k.more):[],box=V.look;box.hidden=!next.length&&!focus.length;if(box.hidden)return box.replaceChildren();
 const p=document.createElement('p');p.className='soft';
 p.textContent=next.length?'Some levels are left out to fit this screen. Look inside:':`Looking inside one part of the ${V.whole}.`;
 box.replaceChildren(p,go(V.all,[],V.icons[2],!focus.length),...focus.map((f,i)=>go(f,focus.slice(0,i+1),i?'':iconFor(f),i===focus.length-1)),...next.map(k=>{const b=go(k.name,[...focus,k.name],focus.length?'':iconFor(k.name));const c=ic('chevron-right');c.classList.add('go');b.append(c);return b}));}
return sankey};
