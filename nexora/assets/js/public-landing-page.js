(() => {
  'use strict';
  const config=window.NEXORA_LANDING_PAGE||{};
  const form=document.getElementById('nlLeadForm');
  if(!form||!config.endpoint)return;
  const message=document.getElementById('nlLeadMessage');
  const submit=form.querySelector('[type="submit"]');
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(document.getElementById('nlWebsite')?.value)return;
    const name=(document.getElementById('nlName')?.value||'').trim();
    const phone=(document.getElementById('nlPhone')?.value||'').trim();
    const email=(document.getElementById('nlEmail')?.value||'').trim();
    const consent=!!document.getElementById('nlConsent')?.checked;
    const details=(document.getElementById('nlDetails')?.value||'').trim();
    if(name.length<2||phone.replace(/\D/g,'').length<8){message.textContent='اكتب الاسم ورقم هاتف صحيحًا.';message.className='nl-form-message error';return;}
    if(!consent){message.textContent='يرجى الموافقة على استخدام البيانات للرد على طلبك.';message.className='nl-form-message error';return;}
    submit.disabled=true;submit.textContent='جارٍ إرسال الطلب...';message.textContent='';
    try{
      const identity=window.NEXORA_TRACKING_IDENTITY||{};
      const response=await fetch(config.endpoint,{method:'POST',headers:{'Content-Type':'application/json','apikey':config.publishableKey},body:JSON.stringify({action:'lead',domain:location.hostname,slug:config.slug,full_name:name,phone,email,details,visitor_id:identity.visitor_id||null,consent,honeypot:document.getElementById('nlWebsite')?.value||''})});
      const data=await response.json().catch(()=>({}));
      if(!response.ok||!data.success)throw new Error(data.error||'تعذر تسجيل الطلب. حاول مرة أخرى أو اتصل بنا مباشرة.');
      if(window.NEXORA?.trackLeadConfirmed)window.NEXORA.trackLeadConfirmed('landing-page-lead-saved');
      form.reset();message.textContent='تم استلام طلبك بنجاح. سنتواصل معك في أقرب وقت.';message.className='nl-form-message success';
    }catch(error){message.textContent=error.message||'حدث خطأ أثناء إرسال الطلب.';message.className='nl-form-message error';}
    finally{submit.disabled=false;submit.textContent='إرسال طلب التواصل';}
  });
})();
