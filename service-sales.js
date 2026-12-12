/* Direct accessory/threading service sales; stock and receipts stay in the existing ledger. */
(function(){
"use strict";
const E=x=>esc(String(x??"")), A=x=>attr(String(x??""));
const types=[["accessory","帮忙加配件"],["thread","穿手串／换线"],["repair","其他手作服务"]];
const items=()=>state.materials.filter(m=>m&&!m.legacyStock&&m.kind!=="tool"&&Number(m.qty)>0);
const available=(m,old)=>Number(m.qty||0)+(old?.serviceItems||[]).filter(x=>x.id===m.id).reduce((a,x)=>a+Number(x.qty||0),0);
function nameFor(type){return types.find(x=>x[0]===type)?.[1]||"手作服务"}
function entry(x={}){
 const manual=x.manual===true;
 const d=document.createElement("div");d.className="line-entry";d.dataset.serviceRow="";d.dataset.serviceMode=manual?"manual":"stock";
 d.style.margin="9px 0";
 d.innerHTML='<div class="flex" style="justify-content:space-between;align-items:center"><b>使用材料</b><button type="button" class="btn small danger" data-service="remove">移除</button></div>'+
 '<label class="check" style="margin:7px 0"><input type="checkbox" data-service-manual '+(manual?'checked':'')+'> 材料未录入库存／顾客自带</label>'+
 '<div data-service-stock '+(manual?'hidden':'')+'><input class="input" type="search" data-service-query placeholder="搜索物料名称、品类、规格" aria-label="搜索物料" style="margin-bottom:7px">'+
 '<select class="select" data-service-stock-id aria-label="选择具体库存物料" '+(manual?'disabled':'')+'></select><div class="hint" data-service-stock-hint></div></div>'+
 '<div data-service-other '+(!manual?'hidden':'')+'><div class="hint" style="margin:5px 0 8px">手动材料模式：无需选择库存物料，不会扣除库存。</div><input class="input" data-service-name placeholder="材料名称，如客人自带珠子" value="'+A(manual?x.name||"":"")+'">'+
 '<label class="field"><span>本组材料实际总成本（元，不乘数量；顾客自带填0）</span><input class="input" type="number" min="0" step="any" data-service-total-cost value="'+A(manual?(x.totalCost??Number(x.unitCost||0)*Number(x.qty||1)):0)+'"></label></div>'+
 '<div class="form-grid" style="margin-top:8px"><label class="field"><span>使用数量</span><input class="input" data-service-qty type="number" min="0.0001" step="any" value="'+A(x.qty??1)+'"></label>'+
 '<label class="field"><span>本组材料收费合计（元）</span><input class="input" data-service-charge type="number" min="0" step="any" value="'+A(x.charge??0)+'"></label></div>';
 const select=d.querySelector("[data-service-stock-id]");
 select.dataset.selected=x.id||"";
 fill(d,"",x.id||"");
 setMode(d,manual);
 return d;
}
function setMode(row,manual){
 row.dataset.serviceMode=manual?"manual":"stock";
 row.querySelector("[data-service-manual]").checked=manual;
 row.querySelector("[data-service-stock]").hidden=manual;
 row.querySelector("[data-service-other]").hidden=!manual;
 const select=row.querySelector("[data-service-stock-id]");
 const query=row.querySelector("[data-service-query]");
 select.disabled=manual;query.disabled=manual;
 if(manual){select.value="";select.dataset.selected="";}
}
function fill(row,query,selected=""){
 const select=row.querySelector("[data-service-stock-id]"),hint=row.querySelector("[data-service-stock-hint]");
 const old=byId(state.sales,document.querySelector("#editor [name=id]")?.value||"");
 const q=String(query||"").trim().toLowerCase();
 const list=items().filter(m=>!q||[m.name,m.subtype,m.spec,m.shape,m.accessoryType,m.beadGroup].join(" ").toLowerCase().includes(q));
 const picked=state.materials.find(m=>m.id===(selected||select.value));
 const shown=list.slice(0,60);
 if(picked&&!shown.some(m=>m.id===picked.id))shown.unshift(picked);
 select.innerHTML='<option value="">请选择库存材料</option>'+shown.map(m=>'<option value="'+A(m.id)+'">'+E(m.name)+'｜余'+E(fmt(available(m,old)))+E(m.unit||"个")+'｜成本'+E(money(m.unitCost))+'</option>').join("");
 if(picked)select.value=picked.id;
 hint.textContent=list.length>60?"结果较多，请继续输入名称缩小范围":"只展示有库存记录；已用完的整串不会出现";
}
function preview(){
 const editor=document.querySelector("#editor");if(!editor?.querySelector("[data-service-form]"))return;
 const rows=[...editor.querySelectorAll("[data-service-row]")];
 const material=rows.reduce((s,r)=>s+(Number(r.querySelector("[data-service-charge]").value)||0),0);
 const labor=Number(editor.querySelector("[name=serviceLabor]").value)||0;
 const old=byId(state.sales,editor.querySelector("[name=id]")?.value);
 let cost=0,unknown=false;
 for(const r of rows){
  const qty=Number(r.querySelector("[data-service-qty]").value)||0;
  if(r.dataset.serviceMode==="manual"||r.querySelector("[data-service-manual]").checked){
   cost+=Number(r.querySelector("[data-service-total-cost]").value)||0;
  }else{
   const m=byId(state.materials,r.querySelector("[data-service-stock-id]").value);
   if(m){cost+=qty*Number(m.unitCost||0);unknown=unknown||!!m.historicalCostUnknown;}
   else if(old)unknown=true;
  }
 }
 const total=material+labor;
 editor.querySelector("[data-service-total]").innerHTML="材料收费 "+money(material)+" ＋ 手工费 "+money(labor)+" ＝ <b>实际收款 "+money(total)+"</b><br>材料实际总成本 "+(unknown?"含待确认物料":money(cost))+"<br><b>"+(unknown?"预计收益：有成本待确认":"预计收益 "+money(total-cost))+"</b>";

}
function form(id=null){
 const s=byId(state.sales,id),editing=!!s;
 if(s&&s.type!=="service")return saleForm(id);
 const content='<input type="hidden" name="id" value="'+A(id||"")+'">'+(editing?'':'<div class="hand-picker-mode-tabs" style="margin-bottom:12px"><button class="btn small" type="button" data-action="new-sale">售出成品</button><button class="btn small primary" type="button" data-action="new-service-sale">加配件／穿手串服务</button></div>')+'<div data-service-form>'+
 '<div class="form-grid">'+
 '<label class="field"><span>服务类型</span><select class="select" name="serviceKind">'+types.map(x=>'<option value="'+x[0]+'" '+(x[0]===s?.serviceKind?'selected':'')+'>'+E(x[1])+'</option>').join("")+'</select></label>'+
 '<label class="field"><span>手工费／穿线费（元，实际收款）</span><input class="input" name="serviceLabor" type="number" min="0" step="any" value="'+A(s?.laborFee??0)+'"></label></div>'+
 '<div class="flex" style="justify-content:space-between;margin-top:13px;align-items:center"><b>材料费（可不添加材料）</b><button class="btn small" type="button" data-service="add">＋ 添加材料</button></div>'+
 '<div class="hint">“材料收费”是向顾客收取的钱；“实际总成本”是你进货花的钱。手填材料的总成本不再乘数量；从库存选择才按入库单价×使用数量计算。顾客自带填0。</div>'+
 '<div data-service-rows></div><div class="info" style="margin-top:12px;font-weight:700" data-service-total></div>'+
 '<div class="form-grid" style="margin-top:12px">'+
 '<label class="field"><span>服务日期</span><input class="input" type="date" name="date" value="'+A(s?.date||today())+'"></label>'+
 '<label class="field wide"><span>订单备注（可写客人自带珠子、线材等）</span><textarea class="input" name="notes" rows="2">'+E(s?.notes||"")+'</textarea></label></div>'+
 '<div class="hint">每次服务单独记账，无须先创建成品。材料费＋手工费为本单收入；材料实际进价用于计算成本，不会当成收款重复相加。</div></div>';
 openModal(editing?"编辑加配件／穿手串服务":"记录加配件／穿手串服务",content,"service-sale-save","保存服务订单");
 const box=document.querySelector("[data-service-rows]");
 (s?.serviceItems||[]).forEach(x=>box.append(entry(x)));preview();
}
function read(){
 const root=document.querySelector("#editor");if(!root||!root.querySelector("[data-service-form]"))throw Error("服务订单表单未打开");
 const id=root.querySelector("[name=id]").value,old=byId(state.sales,id),type=root.querySelector("[name=serviceKind]").value;
 const rawLabor=root.querySelector("[name=serviceLabor]").value, labor=Number(rawLabor);
 if(!types.some(x=>x[0]===type))throw Error("请选择服务类型");
 if(rawLabor===""||!Number.isFinite(labor)||labor<0)throw Error("请填写有效的手工费（可为0）");
 const rows=[...root.querySelectorAll("[data-service-row]")],used=new Map(),list=[];
 for(const [i,row] of rows.entries()){
  const manual=row.dataset.serviceMode==="manual"||row.querySelector("[data-service-manual]").checked;
  const rawQty=row.querySelector("[data-service-qty]").value,qty=Number(rawQty);
  const rawCharge=row.querySelector("[data-service-charge]").value,charge=Number(rawCharge);
  if(rawQty===""||!Number.isFinite(qty)||qty<=0||rawCharge===""||!Number.isFinite(charge)||charge<0)throw Error("第"+(i+1)+"组的数量或材料收费不正确");
  if(manual){
   const name=row.querySelector("[data-service-name]").value.trim(),rawCost=row.querySelector("[data-service-total-cost]").value,totalCost=Number(rawCost);
   if(!name)throw Error("第"+(i+1)+"组请填写材料名称");
   if(rawCost===""||!Number.isFinite(totalCost)||totalCost<0)throw Error("第"+(i+1)+"组材料总成本不正确");
   list.push({manual:true,name,qty,charge,totalCost,unitCost:round(totalCost/qty,8)});
  }else{
   const mid=row.querySelector("[data-service-stock-id]").value,m=byId(state.materials,mid);
   if(!m||m.legacyStock||m.kind==="tool")throw Error("第"+(i+1)+"组请选择具体库存材料");
   if(["颗","个","粒","件","枚","片","串","条","对"].includes(m.unit)&&!Number.isInteger(qty))throw Error("「"+m.name+"」需要使用整数数量");
   used.set(mid,(used.get(mid)||0)+qty);
   list.push({id:mid,manual:false,name:m.name,unit:m.unit,qty,charge,unitCost:Number(m.unitCost||0),costUnknown:!!m.historicalCostUnknown});
  }
 }
 for(const [mid,qty] of used){const m=byId(state.materials,mid);if(qty>available(m,old)+1e-8)throw Error("「"+m.name+"」剩余库存不足，最多可用 "+fmt(available(m,old))+" "+m.unit)}
 const materialsFee=list.reduce((a,x)=>a+x.charge,0),cost=list.reduce((a,x)=>a+(x.manual?Number(x.totalCost||0):x.qty*x.unitCost),0);
 if(!list.length&&labor===0)throw Error("材料费和手工费不能全部为空或0");
 return {id:id||uid(),productId:null,type:"service",serviceKind:type,name:nameFor(type),qty:1,price:round(materialsFee+labor,4),
  cost:round(cost,4),costUnknown:list.some(x=>x.costUnknown),labor:0,laborFee:round(labor,4),materialsRevenue:round(materialsFee,4),
  serviceItems:list,createdAt:old?.createdAt||new Date().toISOString(),date:root.querySelector("[name=date]").value||today(),
  notes:root.querySelector("[name=notes]").value};
}
async function save(){
 const sale=read(),old=byId(state.sales,sale.id);
 await commit(()=>{
  if(old)for(const x of old.serviceItems||[])if(!x.manual){const m=byId(state.materials,x.id);if(m)m.qty=round(Number(m.qty)+Number(x.qty),6)}
  for(const x of sale.serviceItems)if(!x.manual){const m=byId(state.materials,x.id);if(!m||Number(m.qty)+1e-8<Number(x.qty))throw Error("库存不足："+x.name);m.qty=round(Number(m.qty)-Number(x.qty),6)}
  if(old)state.sales[state.sales.findIndex(x=>x.id===old.id)]=sale;
  else state.sales.push(sale);
 },"服务订单已保存，材料库存已同步");
}
function remove(s){
 if(!s||s.type!=="service")return;
 if(!confirm("撤销「"+s.name+"」这笔服务订单？已扣材料将退回库存。"))return;
 commit(()=>{
  for(const x of s.serviceItems||[])if(!x.manual){const m=byId(state.materials,x.id);if(!m)throw Error("关联物料不存在，无法安全退库："+x.name);m.qty=round(Number(m.qty)+Number(x.qty),6)}
  state.sales=state.sales.filter(x=>x.id!==s.id);
 },"服务订单已撤销，材料已退回库存");
}
document.addEventListener("click",e=>{
 const b=e.target.closest("[data-service]");if(!b)return;
 e.preventDefault();
 const act=b.dataset.service,box=document.querySelector("[data-service-rows]");
 if(act==="add"&&box){box.append(entry());preview()}
 else if(act==="remove"){b.closest("[data-service-row]")?.remove();preview()}
});
document.addEventListener("input",e=>{
 const row=e.target.closest?.("[data-service-row]");
 if(row&&e.target.matches("[data-service-query]"))fill(row,e.target.value);
 if(e.target.closest?.("[data-service-form]"))preview();
});
document.addEventListener("click",e=>{
 if(!e.target.matches?.("[data-service-manual]"))return;
 const row=e.target.closest("[data-service-row]");
 if(row)setMode(row,e.target.checked);
});
document.addEventListener("change",e=>{
 const row=e.target.closest?.("[data-service-row]");
 if(!row)return;
 if(e.target.matches("[data-service-manual]"))setMode(row,e.target.checked);
 preview();
});
window.ServiceSales={form,save,remove,preview};
})();
