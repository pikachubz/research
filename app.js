'use strict';
(() => {
const $ = id => document.getElementById(id);
const el = (tag, cls='', value='') => {
  const node=document.createElement(tag);
  if(cls) node.className=cls;
  node.textContent=value;
  return node;
};
const on = (id, fn) => $(id).addEventListener('click',fn);
const cfg=window.JOURNAL;
if(!cfg){ $('empty').textContent='请检查 config.js 文件是否存在，及其引号、逗号是否正确。'; return }
const endpoint=String(cfg.url).trim().replace(/\/+$/,'');
const key=String(cfg.key).trim();
const demo=!endpoint && !key;
const uidRE=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const demoOwner='00000000-0000-4000-a000-000000000001',demoReader='00000000-0000-4000-a000-000000000002';
const categories=['随笔','摄影','学习','科研','生活'];
const scopeNames={private:'仅自己',shared:'指定读者',public:'公开'};
let client, bucket, owner=false, uid='', mode='home', category='全部', posts=[], limit=12;
let reading, editing, items=[], busy=false, dirty=false, expired=false, timer;
const urls=new Set();
const makeURL=file=>{ const url=URL.createObjectURL(file); urls.add(url);return url };
const revoke=url=>{if(urls.delete(url))URL.revokeObjectURL(url)};
const notice=msg=>{
  clearTimeout(timer);$('toast').textContent=msg;$('toast').hidden=false;
  timer=setTimeout(()=>{$('toast').hidden=true},3800)
};
const problem=(e,fallback='操作失败，请检查网络与配置。')=>{
 const s=e?.message||'';
 if(/REVISION_CONFLICT|23505/.test(s)||e?.code==='23505')return '内容已变化。请先复制未保存的文字，刷新后再编辑。';
 if(s.includes('BAD_READERS'))return '读者 UID 不存在或填入了站长自己。请让对方先登录本站。';
 if(s.includes('BAD_IMAGE'))return '有图片不在当前文章的存储目录，请重新添加。';
 if(/OWNER_ONLY|permission denied|row-level security/.test(s))return '权限不足。请检查站长绑定、登录状态和 SQL 脚本。';
 if(e?.code==='PGRST202'||e?.code==='PGRST205')return '找不到数据表或函数。请在本项目运行 01-init.sql 后再刷新。';
 if(/jwt|unauthori|invalid api key/i.test(s))return '项目密钥或登录状态无效，请检查配置并重新登录。';
 return fallback+(e?.code?'（'+String(e.code).slice(0,15)+'）':'')
};
async function checked(request){
 const {data,error}=await request;
 if(error)throw error;
 return data
}
function hint(msg=''){$('hint').textContent=msg;$('hint').hidden=!msg}
function setTitle(){
 document.title=cfg.name;
 for(const id of ['name','author','headline','intro'])$(id).textContent=cfg[id];
 $('copyright').textContent='© '+new Date().getFullYear()+' '+cfg.author+' · '+cfg.name;
 $('env').textContent=demo?'本地演示 · 刷新后还原':'';
 $('previewNotice').hidden=!demo;
 categories.forEach(c=>$('cat').add(new Option(c,c)));
 for(const cat of ['全部',...categories]){
  const btn=el('button','',cat);
  btn.onclick=()=>{category=cat;limit=12;render()};
  $('tabs').append(btn)
 }
}
function controls(){
 $('add').hidden=!owner;
 $('locked').hidden=!uid;
 $('account').textContent=demo?'演示 · '+(owner?'站长':uid?'读者':'访客'):owner?'站长账户':uid?'我的账户':'登录';
 $('account').disabled=false;
 $('locked').textContent=owner?'非公开':'分享给我'
}
// 空配置下的演示只存在于当前页面。正式站点不会上传或读取这些样例。
const examples=[
 ['沿着湖岸，等一阵风','摄影','船帆刚刚展开，水面就有了细小的褶皱。几只鸟从山的另一边飞过来，岸边的人都抬头看了看。','public',1],
 ['山居小记，秋色正浓','随笔','沿着石阶上山，树叶落了厚厚一层。木屋的窗子开着，桌上那本书被风翻了几页。','public',2],
 ['蓝调时刻的光与影','学习','太阳落山之后的十几分钟，远处的山峦一层一层显出深蓝色。今天试着用三种明暗画下它们。','public',3],
 ['下次一起去的地方','生活','下次见面，我们沿着林间小路一直走到湖边。切换为「指定读者」也能看到这篇。','shared',4],
 ['留给自己的一页','科研','有个想法还没写完，明天从这里接着往下想。这是仅站长可见的示例。','private',0]
];
const samplePosts=demo?examples.map(([title,category,body,audience,n],i)=>({
 id:crypto.randomUUID(),title,category,body,audience,images:n?['sample:'+n]:[],revision:1,
 readers:audience==='shared'?[demoReader]:[],created_at:'2026-0'+(5-i)+'-16T02:00:00Z'
})):[];
const sampleFiles=new Map();
function demoRole(role){
 owner=role==='owner';uid=owner?demoOwner:role==='reader'?demoReader:'';
 controls(); refreshDemo(); changeMode('home');
}
function refreshDemo(){
 posts=samplePosts.filter(p=>owner||p.audience==='public'||(uid&&p.audience==='shared'&&p.readers.includes(uid)))
}
async function loadPosts(){
 if(demo) {refreshDemo();return}
 const next=[];
 for(let start=0;;start+=100){
  const batch=await checked(client.from('journal_posts').select('*')
    .order('created_at',{ascending:false}).order('id',{ascending:false}).range(start,start+99));
  next.push(...batch);
  if(batch.length<100)break
 }
 if(!expired)posts=next
}
function changeMode(name){
 mode=name;category='全部';limit=12;$('search').value='';render()
}
function meta(p){
 const line=el('div','meta'),date=new Date(p.created_at);
 line.append(el('b','',p.category),el('span','',date.toLocaleDateString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit'}).replaceAll('/','.')));
 if(p.audience!=='public')line.append(el('em','',scopeNames[p.audience]));
 return line
}
function coverOf(p){return 1+parseInt(p.id[0],16)%4}
function clearImages(root){
 for(const img of root.querySelectorAll('img[data-remote]')){watcher.unobserve(img);revoke(img.src)}
}
const watcher=new IntersectionObserver(entries=>{
 for(const entry of entries)if(entry.isIntersecting){
  const img=entry.target;watcher.unobserve(img);download(img,img.dataset.remote)
 }
},{rootMargin:'250px'});
async function download(img,path){
 if(!img.isConnected||expired)return;
 try{
  const blob=await checked(bucket.download(path));
  if(img.isConnected&&!expired)img.src=makeURL(blob)
 }catch{if(img.isConnected){img.removeAttribute('src');img.alt='图片暂时无法读取，请刷新或检查访问权限'}}
}
function picture(path,alt,cls=''){
 const img=el('img',cls);img.alt=alt;
 if(path.startsWith('sample:'))img.src=landscape(Number(path.slice(7)));
 else if(demo) img.src=sampleFiles.get(path);
 else {img.dataset.remote=path;watcher.observe(img)}
 return img
}
function render(){
 if(expired)return;
 $('hero').hidden=mode!=='home';
 document.querySelectorAll('[data-mode]').forEach(b=>{
  const yes=b.dataset.mode===mode;b.classList.toggle('active',yes);b.setAttribute('aria-pressed',yes)
 });
 for(const b of $('tabs').children){
  const yes=b.textContent===category;b.classList.toggle('active',yes);b.setAttribute('aria-pressed',yes)
 }
 $('feedTitle').textContent=mode==='photos'?'相册':mode==='locked'?$('locked').textContent:'最新手记';
 const q=$('search').value.toLowerCase().trim();
 const rows=posts.filter(p=>(mode!=='locked'||p.audience!=='public')&&(category==='全部'||category===p.category)
   &&(!q||(p.title+'\n'+p.body).toLowerCase().includes(q)));
 const photo=mode==='photos';
 const result=rows.flatMap(p=>photo?p.images.map((path,i)=>({p,path,i})):[{p,path:p.images[0],i:0}]);
 const grid=$('grid');clearImages(grid);grid.replaceChildren();grid.classList.toggle('photos',photo);
 for(const {p,path,i} of result.slice(0,limit)){
  const card=el('button','card'),copy=el('div','copy');
  if(path)card.append(picture(path,p.title+' · 图片 '+(i+1),'cover'));
  else{const cover=el('img','cover');cover.src=landscape(coverOf(p));cover.alt='';card.append(cover)}
  copy.append(meta(p),el('h3','',p.title));
  if(!photo&&p.body)copy.append(el('p','excerpt',p.body.slice(0,180)));
  card.append(copy);card.onclick=()=>openRead(p,i);grid.append(card)
 }
 $('total').textContent='共 '+result.length+(photo?' 张':' 篇');
 $('more').hidden=limit>=result.length;
 $('empty').hidden=!!result.length;
 $('empty').textContent=q||category!=='全部'?'没有找到匹配的内容。':photo?'还没有可浏览的照片。':
    mode==='locked'?'这里暂时没有内容。':owner?'点击右上角「写一篇」，记录第一篇手记。':'暂时没有公开的手记。'
}
async function openRead(p,index){
 if(!demo){
  try{
   const current=await checked(client.from('journal_posts').select('*').eq('id',p.id).maybeSingle());
   if(!current){posts=posts.filter(r=>r.id!==p.id);render();notice('手记已删除或不再可见。');return}
   p=current
  }catch(e){notice(problem(e));return}
 }
 if(expired||$('editor').open||$('read').open)return;
 reading=p;
 $('readMeta').replaceChildren(meta(p));$('readTitle').textContent=p.title;$('readBody').textContent=p.body;
 clearImages($('readImages'));$('readImages').replaceChildren();
 p.images.forEach((path,i)=>$('readImages').append(picture(path,p.title+' · '+(i+1))));
 $('manage').hidden=!owner;
 $('read').showModal();$('read').scrollTop=0;
 if(mode==='photos'&&$('readImages').children[index])$('readImages').children[index].scrollIntoView({block:'nearest'})
}
function account(){
 $('userInfo').textContent=demo?'当前是临时演示，刷新后还原。切换身份可以检查不同读者能看到什么。':
    uid?(owner?'站长 · 可以管理全部手记。':'读者 · 把本站 UID 单独发给站长，即可请对方分享内容。首次绑定站长请看部署指南。'):
        '将前往 GitHub 授权。登录后可查看站长单独分享给你的手记。';
 $('identity').hidden=!uid;$('uid').value=uid;$('roles').hidden=!demo;
 $('sign').hidden=demo;$('sign').textContent=uid?'退出登录':'通过 GitHub 登录';
 $('copy').textContent='复制 UID';
 document.querySelectorAll('[data-role]').forEach(b=>b.classList.toggle('active',b.dataset.role===(owner?'owner':uid?'reader':'guest')));
 $('userDialog').showModal()
}
function wipe(){
 expired=true;posts=[];owner=false;uid='';reading=null;editing=null;items=[];dirty=false;
 watcher.disconnect();for(const url of urls)revoke(url);
 document.querySelectorAll('dialog[open]').forEach(d=>d.close());
 for(const id of ['grid','readImages','readBody','readTitle','thumbs','userInfo','readMeta'])$(id).replaceChildren();
 $('form').reset();$('uid').value='';$('search').value='';$('add').hidden=true;$('locked').hidden=true
}
async function authAction(){
 $('sign').disabled=true;
 if(uid){
  wipe();
  try{await client.auth.signOut({scope:'local'})}catch{}
  finally{
   for(const k of Object.keys(sessionStorage))if(k.startsWith('mountain-journal-'))sessionStorage.removeItem(k);
   location.replace(location.pathname)
  }
 }else{
  try{await checked(client.auth.signInWithOAuth({provider:'github',options:{redirectTo:new URL('./',location.href).href}}))}
  catch(e){$('userInfo').textContent=problem(e,'登录失败，请检查 GitHub 登录配置。');$('sign').disabled=false}
 }
}
async function start(){
 setTitle();
 if(demo){demoRole('owner');return}
 if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(endpoint)||!/^sb_publishable_[a-zA-Z0-9_-]+$/.test(key))
  throw new Error('CONFIG');
 if(location.protocol!=='https:'&&!['localhost','127.0.0.1'].includes(location.hostname))throw new Error('HTTPS');
 // 本标签页保留 Supabase 会话，不持久保存 GitHub 提供的访问令牌。
 const storage={
  getItem:k=>sessionStorage.getItem(k),
  removeItem:k=>sessionStorage.removeItem(k),
  setItem(k,v){
   if(v.startsWith('{')){
    const data=JSON.parse(v);delete data.provider_token;delete data.provider_refresh_token;v=JSON.stringify(data)
   }
   sessionStorage.setItem(k,v)
  }
 };
 client=window.supabase.createClient(endpoint,key,{
  auth:{storage,storageKey:'mountain-journal-'+new URL(endpoint).hostname.split('.')[0],
    flowType:'pkce',detectSessionInUrl:false,persistSession:true,autoRefreshToken:true},
  global:{fetch:(url,opts)=>fetch(url,{...opts,cache:'no-store',referrerPolicy:'no-referrer'})}
 });
 bucket=client.storage.from('journal-media');
 const params=new URLSearchParams(location.search);
 if(params.has('code')||params.has('error')||location.hash){
  history.replaceState({},'',location.pathname);
  if(params.has('code')){
   try{await checked(client.auth.exchangeCodeForSession(params.get('code')))}
   catch{hint('登录回调失败。请在同一标签页重试，并核对 GitHub 与 Supabase 的回调地址。')}
  }else hint('登录未完成，请重新授权。')
 }
 const {session}=await checked(client.auth.getSession());
 uid=session?.user?.id||'';
 if(uid)owner=await checked(client.rpc('journal_is_owner'));
 client.auth.onAuthStateChange((event,s)=>{
  if(!expired&&uid&&(event==='SIGNED_OUT'||(s&&s.user.id!==uid))){
   wipe();location.replace(location.pathname)
  }
 });
 controls();await loadPosts();render()
}

function scopeChange(){
 const s=$('scope').value;
 $('shareBox').hidden=s!=='shared';
 $('scopeText').textContent={private:'仅站长可见',shared:'仅站长与所选读者可见',public:'任何人都可以查看并保存图文'}[s];
 $('save').textContent=s==='public'?'公开发布':'保存'
}
function setBusy(on,text){
 busy=on;
 for(const c of $('form').elements)c.disabled=on;
 if(on)$('save').textContent=text;
 else scopeChange()
}
function drawItems(){
 clearImages($('thumbs'));$('thumbs').replaceChildren();
 $('quota').textContent=items.length+' / 6';
 items.forEach((it,i)=>{
  const box=el('div','thumb'),b=el('button','','×');
  let img;
  if(it.file){img=el('img');img.src=it.preview;img.alt='新图 '+(i+1)}
  else img=picture(it.path,'原图 '+(i+1));
  b.type='button';b.setAttribute('aria-label','移除图片 '+(i+1));
  b.onclick=()=>{
    if(busy)return;
    if(it.preview)revoke(it.preview);
    items.splice(i,1);dirty=true;drawItems()
  };
  box.append(img,b);$('thumbs').append(box)
 })
}
async function openEditor(p=null){
 if(!owner||busy)return;
 let readers=[];
 if(p?.audience==='shared'){
  try{readers=demo?p.readers:await checked(client.rpc('journal_readers',{p_id:p.id}))}
  catch(e){$('read').close();notice(problem(e));return}
 }
 if(expired)return;
 if($('read').open)$('read').close();
 editing=p;dirty=false;$('form').reset();$('editError').textContent='';
 $('editTitle').textContent=p?'编辑手记':'写一篇';
 $('title').value=p?.title||'';$('body').value=p?.body||'';
 $('cat').value=p?.category||categories[0];$('scope').value=p?.audience||'private';
 $('readers').value=readers.join('\n');$('readers').placeholder=demo?demoReader:'每行一个本站 UID，需先登录本站';
 items=(p?.images||[]).map(path=>({path}));drawItems();scopeChange();
 $('editor').showModal();$('editor').scrollTop=0;$('title').focus()
}
function closeEditor(force=false){
 if(!force&&(busy||(dirty&&!confirm('放弃尚未保存的更改？'))))return;
 for(const it of items)if(it.preview&&!it.keep)revoke(it.preview);
 items=[];editing=null;dirty=false;
 clearImages($('thumbs'));$('thumbs').replaceChildren();$('form').reset();$('editor').close()
}
async function compress(file){
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>15*1024*1024)
   throw Error('请选择 15 MB 以内的 JPG、PNG 或 WebP 图片。');
 const src=makeURL(file),img=new Image();img.src=src;
 try{
  await img.decode();
  const scale=Math.min(1,1920/Math.max(img.naturalWidth,img.naturalHeight));
  const cv=document.createElement('canvas');
  cv.width=Math.max(1,Math.round(img.naturalWidth*scale));cv.height=Math.max(1,Math.round(img.naturalHeight*scale));
  const ctx=cv.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,cv.width,cv.height);ctx.drawImage(img,0,0,cv.width,cv.height);
  for(const q of [.86,.72,.55]){
    const jpg=await new Promise(resolve=>cv.toBlob(resolve,'image/jpeg',q));
    if(jpg&&jpg.size<=2097152)return jpg
  }
  throw Error()
 }catch{throw Error('无法解码或压缩到 2 MB 以内，请先缩小图片再试。')}
 finally{revoke(src)}
}
async function addFiles(){
 const selected=[...$('files').files];$('files').value='';$('editError').textContent='';
 if(items.length+selected.length>6){$('editError').textContent='一篇最多添加 6 张图片。';return}
 setBusy(true,'处理图片…');
 try{
  for(const file of selected){
   const blob=await compress(file);
   items.push({file:blob,preview:makeURL(blob)});dirty=true
  }
 }catch(e){$('editError').textContent=e.message}
 finally{drawItems();setBusy(false)}
}
function recipients(){
 if($('scope').value!=='shared')return [];
 const ids=[...new Set($('readers').value.trim().toLowerCase().split(/[\s,，;；]+/).filter(Boolean))];
 if(!ids.length||ids.length>30||ids.some(id=>!uidRE.test(id)||id===uid))
   throw Error('请填入 1 至 30 个读者的本站 UID，不含站长自己。');
 if(demo&&ids.some(id=>id!==demoReader))throw Error('演示读者的 UID 为 '+demoReader);
 return ids
}
// 先在数据库中撤掉引用，再删除文件。网络中断时，丢失引用的文件仍只对站长开放。
async function clean(paths){
 if(!paths.length)return true;
 if(demo){
  for(const path of paths){revoke(sampleFiles.get(path));sampleFiles.delete(path)}
  return true
 }
 try{const removed=await checked(bucket.remove(paths));return removed?.length===paths.length}
 catch{return false}
}
async function afterChange(message,cleanOK){
 try{
  await loadPosts();changeMode('home');window.scrollTo(0,0);
  if(!cleanOK)hint('图文权限已经更新，部分旧图片未能清理。请按指南核对未引用文件。');
  else hint();
  notice(message)
 }catch(e){
  posts=[];render();hint(message+'。列表未刷新，请重新加载网页。')
 }
}
async function savePost(event){
 event.preventDefault();if(!owner||busy)return;
 $('editError').textContent='';
 const title=$('title').value.trim(),body=$('body').value.trim(),audience=$('scope').value;
 if(!title||(!body&&!items.length)){$('editError').textContent='请填写标题，并写正文或添加至少一张图片。';return}
 let readers;
 try{readers=recipients()}catch(e){$('editError').textContent=e.message;return}
 if(audience==='public'&&editing?.audience!=='public'&&!confirm('确定公开这篇手记及全部配图？任何人都可以查看和保存。'))return;
 const id=editing?.id||crypto.randomUUID(),uploaded=[],images=[],old=editing?.images||[];
 let committed=false;
 setBusy(true,'正在保存…');
 try{
  for(const it of items){
   if(it.file){
    const path=id+'/'+crypto.randomUUID()+'.jpg';
    if(demo){sampleFiles.set(path,it.preview);it.keep=true}
    else await checked(bucket.upload(path,it.file,{contentType:'image/jpeg',cacheControl:'0',upsert:false}));
    uploaded.push(path);images.push(path)
   }else images.push(it.path)
  }
  const category=$('cat').value;
  if(demo){
   const next={title,body,id,category,audience,images,readers,created_at:editing?.created_at||new Date().toISOString(),revision:(editing?.revision||0)+1};
   if(editing)samplePosts.splice(samplePosts.findIndex(p=>p.id===id),1,next);
   else samplePosts.unshift(next)
  }else{
   await checked(client.rpc('journal_save',{p_id:id,p_revision:editing?.revision||0,p_title:title,
     p_body:body,p_category:category,p_audience:audience,p_images:images,p_readers:readers}))
  }
  committed=true;
  closeEditor(true);
  const ok=await clean(old.filter(path=>!images.includes(path)));
  await afterChange(demo?'演示已保存，刷新后还原':'已保存 · '+scopeNames[audience],ok)
 }catch(e){
  // 请求结果不明确时不删除可能已经引用的文件。私有桶里可由站长按指南核对。
  if(committed){hint('已保存，请刷新页面。');return}
  const knownFailure=e?.code==='P0001'||e?.code==='42501';
  if(knownFailure)await clean(uploaded);
  $('editError').textContent=problem(e,'未能确认保存结果。请保留文字，在另一标签页登录核对后再试。')
 }finally{setBusy(false)}
}
async function deletePost(){
 if(!owner||busy||!confirm('永久删除这篇手记和配图？此操作无法撤销。'))return;
 const p=reading;busy=true;$('remove').disabled=true;$('edit').disabled=true;
 try{
  if(demo)samplePosts.splice(samplePosts.findIndex(x=>x.id===p.id),1);
  else await checked(client.rpc('journal_delete',{p_id:p.id,p_revision:p.revision}));
  $('read').close();await afterChange('手记已删除',await clean(p.images))
 }catch(e){$('read').close();notice(problem(e,'无法确认删除结果，请刷新核对。'))}
 finally{busy=false;$('remove').disabled=false;$('edit').disabled=false}
}
on('account',account);on('sign',authAction);
on('copy',async()=>{
 try{await navigator.clipboard.writeText(uid);$('copy').textContent='已复制'}
 catch{$('uid').select();$('copy').textContent='请手动复制选中的 UID'}
});
on('home',()=>{changeMode('home');window.scrollTo(0,0)});
on('add',()=>openEditor());on('edit',()=>openEditor(reading));on('remove',deletePost);
on('more',()=>{limit+=12;render()});
$('scope').onchange=scopeChange;$('files').onchange=addFiles;
$('form').onsubmit=savePost;$('form').oninput=()=>{dirty=true};
$('search').oninput=()=>{limit=12;render()};
$('editor').oncancel=e=>{e.preventDefault();closeEditor()};
$('read').onclose=()=>{clearImages($('readImages'));$('readImages').replaceChildren()};
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>{
 const d=b.closest('dialog');if(d.id==='editor')closeEditor();else d.close()
});
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>changeMode(b.dataset.mode));
document.querySelectorAll('[data-role]').forEach(b=>b.onclick=()=>{$('userDialog').close();demoRole(b.dataset.role)});
window.addEventListener('beforeunload',e=>{if(dirty||busy){e.preventDefault();e.returnValue=''}});
window.addEventListener('pageshow',e=>{if(!demo&&e.persisted)location.reload()});
start().catch(e=>{
 $('empty').textContent=e.message==='CONFIG'?'配置不完整。请检查 config.js 中的 Project URL 和 Publishable key。':
  e.message==='HTTPS'?'正式配置请通过 GitHub Pages 的 HTTPS 地址打开。离线演示请保留两个空值。':
  problem(e,'连接失败，请核对 Project URL、公开密钥、网络和数据库初始化步骤。');
 if($('account').disabled)$('account').textContent='未连接'
});
})();
