// Confirmation document only: no taxes, payment claims, network calls, or storage.
function confirmationPdfBytes(pages){
 const enc=new TextEncoder(),chunks=[],offsets=[0];let cursor=0;
 function put(data){const bytes=typeof data==='string'?enc.encode(data):data;chunks.push(bytes);cursor+=bytes.length;}
 function obj(id,parts){offsets[id]=cursor;put(id+' 0 obj\n');for(const part of parts)put(part);put('\nendobj\n');}
 put('%PDF-1.4\n');
 obj(1,['<< /Type /Catalog /Pages 2 0 R >>']);
 obj(2,['<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>']);
 for(let i=0;i<pages.length;i++){
  const n=3+i*3,{width,height,jpeg}=pages[i],content='q\n595.28 0 0 841.89 0 0 cm\n/Sheet Do\nQ\n';
  obj(n,['<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Sheet '+(n+2)+' 0 R >> >> /Contents '+(n+1)+' 0 R >>']);
  obj(n+1,['<< /Length '+enc.encode(content).length+' >>\nstream\n',content,'endstream']);
  obj(n+2,['<< /Type /XObject /Subtype /Image /Width '+width+' /Height '+height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpeg.length+' >>\nstream\n',jpeg,'\nendstream']);
 }
 const xref=cursor;put('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
 for(let i=1;i<offsets.length;i++)put(String(offsets[i]).padStart(10,'0')+' 00000 n \n');
 put('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
 return new Blob(chunks,{type:'application/pdf'});
}
function confirmationMoney(cents){
 return new Intl.NumberFormat('ar-SA',{minimumFractionDigits:2,maximumFractionDigits:2}).format(cents/100)+' ر.س';
}
function confirmationPickupTime(value){
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))return null;
 const wall=Date.parse(value+':00Z');
 if(!Number.isFinite(wall)||new Date(wall).toISOString().slice(0,16)!==value)return null;
 return wall-3*60*60*1000; // The merchant enters Saudi local time (UTC+03:00).
}
async function renderConfirmation(order){
 if(document.fonts){try{await document.fonts.load('700 36px Cairo','تأكيد الطلب تفاصيل المنتجات');await document.fonts.load('400 28px Cairo','تفاصيل الطلب');}catch{}}
 const pageSize=11,count=Math.ceil(order.items.length/pageSize),total=order.items.reduce((sum,i)=>sum+i.price*i.qty,0);
 const saudiDate=new Intl.DateTimeFormat('ar-SA-u-ca-gregory',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Riyadh'});
 const when=saudiDate.format(order.at),pickup=Number.isFinite(order.pickupAt)?saudiDate.format(order.pickupAt):'';
 const ar=new Intl.NumberFormat('ar-SA');
 const pages=[];
 for(let p=0;p<count;p++){
  const c=document.createElement('canvas');c.width=1240;c.height=1754;
  const t=c.getContext('2d',{alpha:false});if(!t)throw Error('تعذّر تجهيز PDF على هذا الجهاز.');
  function rect(x,y,w,h,color){t.fillStyle=color;t.fillRect(x,y,w,h);}
  function line(value,x,y,size,weight=500,color='#241c33',align='right',max){
   t.fillStyle=color;t.font=weight+' '+size+'px Cairo, "Geeza Pro", Tahoma, Arial, sans-serif';t.direction='rtl';t.textAlign=align;
   if(max)t.fillText(value,x,y,max);else t.fillText(value,x,y);
  }
  rect(0,0,1240,1754,'#fff');
  rect(0,0,1240,270,'#231742');rect(0,267,1240,7,'#dc83b9');
  line(order.store,1155,87,34,700,'#e9c9f6','right',1069);
  line('تأكيد طلب استلام',1155,165,57,900,'#fff');
  line('اعتمده التاجر',1155,222,27,600,'#f4dcea');
  rect(74,315,1092,pickup?210:185,'#f8f3fc');
  line('مرجع الطلب',1140,360,23,600,'#624b7b');line(order.ref,1140,411,31,800);
  line('التاريخ (توقيت السعودية)',625,360,23,600,'#624b7b');line(when,625,411,27,700);
  line('طريقة الاستلام: من المطعم',1140,467,24,700);
  if(order.buyer)line('اسم العميل: '+order.buyer,625,467,24,500,'#241c33','right',520);
  if(pickup)line('موعد الاستلام: '+pickup,1140,505,24,700,'#51356c');
  rect(74,537,1092,55,'#efe5f7');
  line('الصنف',1137,575,24,800);line('الكمية',535,575,24,800,'#241c33','center');line('سعر الوحدة',347,575,24,800,'#241c33','center');line('المجموع',103,575,24,800,'#241c33','left');
  for(const [n,i] of order.items.slice(p*pageSize,(p+1)*pageSize).entries()){
   const y=593+n*60;
   rect(74,y,1092,59,n%2?'#faf6fd':'#fff');
   line(i.name,1137,y+39,27,700,'#241c33','right',475);line(ar.format(i.qty),535,y+39,24,600,'#241c33','center');
   line(confirmationMoney(i.price),347,y+39,23,600,'#241c33','center');line(confirmationMoney(i.price*i.qty),103,y+39,23,800,'#241c33','left');
  }
  if(p===count-1){
   const y=Math.min(1310,635+order.items.slice(p*pageSize).length*60);
   rect(74,y,1092,73,'#231742');
   line('الإجمالي: '+confirmationMoney(total),1140,y+49,35,900,'#fff');
   line('لا يُثبت هذا المستند دفع المبلغ.',1140,y+118,25,600,'#534664');
  }else line('يتبع في الصفحة التالية',1140,1320,26,600,'#534664');
  rect(74,1595,1092,2,'#e5dbea');
  line('تأكيد طلب فقط · ليس فاتورة ضريبية أو إيصال دفع',1140,1645,25,700,'#51356c');
  line('منيو الذات',1140,1692,22,600,'#624b7b');line('الصفحة '+ar.format(p+1)+' من '+ar.format(count),103,1692,22,600,'#624b7b','left');
  const source=c.toDataURL('image/jpeg',.9),body=source.split(',')[1];if(!body||!source.startsWith('data:image/jpeg;'))throw Error('تعذّر إنشاء ملف PDF.');
  pages.push({width:c.width,height:c.height,jpeg:Uint8Array.from(atob(body),v=>v.charCodeAt(0))});
  c.width=1;c.height=1;
 }
 return confirmationPdfBytes(pages);
}
