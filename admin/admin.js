(() => {
  const $ = (s) => document.querySelector(s);
  const login = $('#login'), app = $('#app');
  const validConfig = window.MG_SUPABASE_URL && window.MG_SUPABASE_ANON_KEY &&
    !window.MG_SUPABASE_URL.includes('PASTE_') && !window.MG_SUPABASE_ANON_KEY.includes('PASTE_');
  if (!window.supabase || !validConfig) {
    $('#login-message').textContent = 'Admin setup is incomplete. The site owner must configure the Supabase project settings first.';
    $('#login-form').addEventListener('submit', e => e.preventDefault());
    return;
  }
  const db = window.supabase.createClient(window.MG_SUPABASE_URL, window.MG_SUPABASE_ANON_KEY);
  let profile = null;
  const say = (selector, msg, bad = false) => { const el = $(selector); el.textContent = msg; el.style.color = bad ? '#a13e32' : ''; };
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const isOwner = () => profile?.role === 'owner';
  $('#login-form').addEventListener('submit', async e => {
    e.preventDefault(); say('#login-message','Signing in…');
    const {error} = await db.auth.signInWithPassword({email:$('#email').value.trim(),password:$('#password').value});
    if (error) return say('#login-message',error.message,true);
    await boot();
  });
  $('#signout').onclick = async () => { await db.auth.signOut(); location.reload(); };
  async function boot() {
    const {data:{user}} = await db.auth.getUser();
    if (!user) return;
    const {data,error} = await db.from('admin_profiles').select('display_name,role,active').eq('user_id',user.id).single();
    if (error || !data || !data.active) { await db.auth.signOut(); return say('#login-message','This account has no active M&G admin permission. Contact the institute owner.',true); }
    profile = data;
    login.hidden = true; app.hidden = false;
    $('#identity').textContent = (profile.display_name || user.email) + ' · ' + profile.role.replace('_',' ');
    document.querySelectorAll('.owner-only').forEach(el => el.hidden = !isOwner());
    document.querySelectorAll('.tab').forEach(tab => tab.onclick = () => showTab(tab.dataset.tab));
    await Promise.all([loadProducts(),loadMedia(),isOwner()?loadReview():Promise.resolve()]);
  }
  function showTab(name) {
    document.querySelectorAll('.workspace').forEach(el => el.hidden = el.id !== name);
    document.querySelectorAll('.tab').forEach(el => el.classList.toggle('active',el.dataset.tab===name));
  }
  $('#product-form').addEventListener('submit', async e => {
    e.preventDefault(); say('#product-message','Submitting…');
    const row = {name:$('#product-name').value.trim(),category:$('#product-category').value.trim(),description:$('#product-description').value.trim(),image_url:$('#product-image').value.trim()||null,sort_order:Number($('#product-order').value)||0,status:'pending',submitted_by:(await db.auth.getUser()).data.user.id};
    const {error} = await db.from('cms_products').insert(row);
    if (error) return say('#product-message',error.message,true);
    e.target.reset(); say('#product-message','Submitted. The owner must approve it before it appears publicly.'); await loadProducts(); if(isOwner()) await loadReview();
  });
  async function loadProducts() {
    const {data,error}=await db.from('cms_products').select('id,name,category,status,created_at').order('created_at',{ascending:false});
    if(error) return $('#product-list').innerHTML='<div class="empty">Could not load products: '+escapeHtml(error.message)+'</div>';
    $('#product-list').innerHTML=data.length?data.map(p=>'<article class="item"><div><b>'+escapeHtml(p.name)+'</b><p>'+escapeHtml(p.category||'Uncategorised')+'</p><span class="status">'+escapeHtml(p.status)+'</span></div></article>').join(''):'<div class="empty">No product submissions yet.</div>';
  }
  $('#refresh-products').onclick=loadProducts;
  $('#media-form').addEventListener('submit',async e=>{
    e.preventDefault();const file=$('#media-file').files[0];if(!file)return;
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024)return say('#media-message','Choose a JPG, PNG or WebP image up to 5 MB.',true);
    say('#media-message','Uploading…');
    const user=(await db.auth.getUser()).data.user, ext=file.type==='image/png'?'png':file.type==='image/webp'?'webp':'jpg',path=user.id+'/'+crypto.randomUUID()+'.'+ext;
    const {error:upErr}=await db.storage.from('mg-media').upload(path,file,{cacheControl:'3600',upsert:false,contentType:file.type});
    if(upErr)return say('#media-message',upErr.message,true);
    const {data:{publicUrl}}=db.storage.from('mg-media').getPublicUrl(path);
    const {error}=await db.from('cms_media').insert({storage_path:path,public_url:publicUrl,caption:$('#media-caption').value.trim(),status:'pending',submitted_by:user.id});
    if(error)return say('#media-message','File uploaded, but its approval record failed. Contact the owner. '+error.message,true);
    e.target.reset();say('#media-message','Upload complete and awaiting owner approval.');await loadMedia();if(isOwner())await loadReview();
  });
  async function loadMedia(){
    const {data,error}=await db.from('cms_media').select('id,public_url,caption,status').order('created_at',{ascending:false});
    if(error)return $('#media-list').innerHTML='<div class="empty">'+escapeHtml(error.message)+'</div>';
    $('#media-list').innerHTML=data.length?data.map(m=>'<article class="media-card"><img src="'+escapeHtml(m.public_url)+'" alt=""><p>'+escapeHtml(m.caption||'Untitled image')+'</p><span class="status">'+escapeHtml(m.status)+'</span></article>').join(''):'<div class="empty">No uploaded media yet.</div>';
  }
  async function loadReview(){
    if(!isOwner())return;
    const [p,m]=await Promise.all([db.from('cms_products').select('*').eq('status','pending').order('created_at'),db.from('cms_media').select('*').eq('status','pending').order('created_at')]);
    if(p.error||m.error)return $('#review-list').innerHTML='<div class="empty">Could not load approvals. Check database policies.</div>';
    const rows=[...(p.data||[]).map(x=>({...x,kind:'product'})),...(m.data||[]).map(x=>({...x,kind:'media'}))];
    $('#pending-count').textContent=rows.length;
    $('#review-list').innerHTML=rows.length?rows.map(x=>'<article class="item"><div><b>'+escapeHtml(x.kind==='product'?x.name:(x.caption||'Image upload'))+'</b><p>'+escapeHtml(x.kind==='product'?(x.description||''):(x.storage_path||''))+'</p><span class="status">pending '+x.kind+'</span></div><div class="actions"><button class="approve" data-kind="'+x.kind+'" data-id="'+x.id+'" data-action="approve">Approve &amp; publish</button><button data-kind="'+x.kind+'" data-id="'+x.id+'" data-action="reject">Reject</button></div></article>').join(''):'<div class="empty">Nothing is waiting for approval.</div>';
  }
  $('#review-list').addEventListener('click',async e=>{
    const b=e.target.closest('button[data-action]');if(!b)return;
    const table=b.dataset.kind==='product'?'cms_products':'cms_media',status=b.dataset.action==='approve'?'published':'rejected';
    b.disabled=true;const {error}=await db.from(table).update({status,reviewed_by:(await db.auth.getUser()).data.user.id,reviewed_at:new Date().toISOString()}).eq('id',b.dataset.id);
    if(error){b.disabled=false;return alert(error.message);}await loadReview();await loadProducts();await loadMedia();
  });
  $('#refresh-review').onclick=loadReview;
  db.auth.getSession().then(({data:{session}})=>{if(session)boot();});
})();