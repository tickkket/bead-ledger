/* v77: move intact purchased items between materials and sellable products.
 * Transfers are not purchases or sales. Every movement preserves unit cost,
 * images, source lineage and a durable audit record. Handmade compositions are excluded.
 */
(function(){
"use strict";
let busy=false;
const whole=x=>Number.isSafeInteger(Number(x))&&Number(x)>0?Number(x):null;
const mat=id=>state.materials.find(m=>m.id===id);
const prod=id=>state.products.find(p=>p.id===id);
const keyword=/时来运转|時來運轉|挂件|掛件/;
const countUnits=new Set(["串","个","件","颗","粒","枚","片","对","双","条","只","套","组","根"]);
const keywordCandidate=m=>!!m&&keyword.test(String(m.name||""));
const eligible=m=>!!m&&!m.legacyStock&&["bead","metal","supply"].includes(m.kind)&&countUnits.has(m.unit)&&
 Number.isFinite(Number(m.qty))&&Number(m.qty)>=1&&!m.historicalCostUnknown&&
 Number.isFinite(Number(m.unitCost))&&Number(m.unitCost)>=0;
const canToProduct=m=>eligible(m)&&(m.kind==="bead"&&m.unit==="串"||keywordCandidate(m));
const isFullyTransferred=m=>isTransferLinkedMaterial(m)&&Number(m.qty)<=0;
const canToMaterial=p=>!!p&&p.type==="out"&&Number.isInteger(Number(p.stock))&&Number(p.stock)>0&&Number.isFinite(Number(p.buyPrice))&&!p.cost?.unknownMaterialCost;
const linkedProduct=m=>m&&(prod(m.linkedProductId)||prod(m.sourceProductId))||null;
const linkedMaterial=p=>p&&mat(p.linkedMaterialId)||null;
const isTransferLinkedMaterial=m=>!!(m&&(m.linkedProductId||m.sourceProductId));
const isTransferLinkedProduct=p=>!!(p&&p.linkedMaterialId);
function qtyCheck(value,available,unit="件"){
 const q=whole(value);
 if(q===null||q>Number(available))throw Error("请填写本次切换数量（正整数，不得超过现有库存 "+Number(available)+" "+unit+"）");
 return q;
}
function moneyCost(x){return Number.isFinite(Number(x))?round(Number(x),8):NaN}
function sameCost(a,b){return Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-7}
function transferLog(direction,material,product,qty,unitCost,origin){
 state.inventoryTransfers=Array.isArray(state.inventoryTransfers)?state.inventoryTransfers:[];
 state.inventoryTransfers.push({id:uid(),date:new Date().toISOString(),direction,
  qty,materialId:material.id,productId:product.id,materialName:material.name,productName:product.name,
  unitCost,unit:material.unit||"串",reference:origin||"",note:direction==="material-to-product"?"物料转成可售成品":"未售成品转回物料"});
}
async function transact(fn){
 if(busy||window.StrandSplit?.isBusy?.())throw Error("另一个库存转换正在保存，请先完成");
 busy=true;const snapshot=structuredClone(state);
 try{const result=fn();await persist();return result;}
 catch(err){state=snapshot;throw err}
 finally{busy=false}
}
function moveToProduct(id,number,options={}){
 const original=mat(id);
 if(!canToProduct(original))throw Error("只能把尚有库存、成本明确的完整素串或「时来运转／挂件」物料转成成品");
 const qty=qtyCheck(number,original.qty,original.unit),cost=moneyCost(original.unitCost);
 if(!Number.isFinite(cost)||cost<0)throw Error("原进价无效，不能转换");
 const linked=linkedProduct(original);
 if((original.linkedProductId||original.sourceProductId)&&(!linked||linked.type!=="out"))
  throw Error("关联的原始成品记录不存在，不能另建重复批次");
 let product=linked;
 if(product){
  if(product.linkedMaterialId!==original.id)throw Error("原库存来源不一致，不能合并成品");
  if(!sameCost(moneyCost(product.buyPrice),cost))throw Error("成品与原库存成本不同，不能合并");
  if((product.transferUnit||"串")!==original.unit)throw Error("关联成品与物料单位不一致，不能合并");
  product.stock=round(Number(product.stock)+qty,6);
  product.producedQty=round(Number(product.producedQty)+qty,6);
 }else{
  const name=String(options.name||original.name||"").trim();
  const selling=options.price===undefined?Number(original.suggestedPrice||0):Number(options.price);
  if(!name)throw Error("请填写用于销售的成品名称");
  if(!Number.isFinite(selling)||selling<0)throw Error("请输入有效的成品售价（可填0）");
  product={id:uid(),type:"out",name,usageStatus:"未用",price:selling,
   buyPrice:cost,cost:{unit:cost,material:cost,labor:0,stall:0,tool:0},
   producedQty:qty,stock:qty,source:original.source||"",notes:original.notes||"",
   image:original.image||"",sameOnline:false,linkedMaterialId:original.id,
   transferUnit:original.unit,transferOrigin:"original-material",
   createdAt:new Date().toISOString(),spec:original.spec||"",
   subtype:original.subtype||"",beadGroup:original.beadGroup||"",shape:original.shape||"",
   purchaseType:original.purchaseType||""
  };
  state.products.push(product);
  original.linkedProductId=product.id;
 }
 original.qty=round(Number(original.qty)-qty,6);
 transferLog("material-to-product",original,product,qty,cost,original.source||"");
 return {qty,material:original,product,cost};
}
async function toProduct(id,number,options={}){
 if(!canToProduct(mat(id)))throw Error("请选择可以转换的完整素串或挂件库存");
 return transact(()=>moveToProduct(id,number,options));
}
function suggestedCandidates(){
 return state.materials.filter(m=>keywordCandidate(m)&&Number.isInteger(Number(m.qty))&&canToProduct(m));
}
async function convertSuggested(items){
 if(!Array.isArray(items)||!items.length)throw Error("请至少勾选一条需要转成品的物料");
 const unique=new Set();
 const validated=items.map(x=>{
  if(unique.has(x.id))throw Error("同一条物料不能重复转换");
  unique.add(x.id);
  const m=mat(x.id);
  if(!keywordCandidate(m)||!canToProduct(m)||!Number.isInteger(Number(m.qty)))
   throw Error("候选物料已发生变化，请重新核对");
  const price=x.price===""||x.price===undefined?Number(m.suggestedPrice||0):Number(x.price);
  if(!Number.isFinite(price)||price<0)throw Error("「"+m.name+"」的售价不正确");
  return {id:m.id,qty:Number(m.qty),price};
 });
 return transact(()=>validated.map(x=>moveToProduct(x.id,x.qty,{price:x.price})));
}
async function toMaterial(id,number,options={}){
 const p=prod(id);
 if(!canToMaterial(p))throw Error("只能把尚未售出的外购成品转成素串物料；已售件数不能退回");
 const qty=qtyCheck(number,p.stock,p.transferUnit||"件"),cost=moneyCost(p.buyPrice);
 const result=await transact(()=>{
  const product=prod(id);
  let m=linkedMaterial(product);
  if(product.linkedMaterialId&&!m)throw Error("关联的原始物料记录不存在，不能重新生成重复库存");
  if(m){
   if(!["bead","metal","supply"].includes(m.kind)||!countUnits.has(m.unit))throw Error("关联物料的单位不支持完整库存转换");
   if(p.transferUnit&&m.unit!==p.transferUnit)throw Error("关联物料的计量单位已改变，请先核对来源");
   if(!sameCost(moneyCost(m.unitCost),cost))throw Error("成品与物料采购成本不一致，不能转回");
   m.qty=round(Number(m.qty)+qty,6);
  }else{
   const name=String(options.name||product.name||"").trim();
   const beadGroup=String(options.beadGroup||inferStoneClass(name));
   const subtype=String(options.subtype||name).trim();
   const hardness=String(options.hardness||"");
   if(!name||!subtype)throw Error("请填写物料名称和珠子品类");
   if(!countUnits.has(options.unit||p.transferUnit||"串"))throw Error("请选择按个、颗或串等单件计数的库存单位");
   if(!STONE_CLASS_NAMES.includes(beadGroup))throw Error("请选择正确的珠子大类");
   if(isHardnessGroup(beadGroup)&&!HARDNESS_VALUES.has(hardness))throw Error("晶石或玉石需要选择高硬度或低硬度");
   m={id:uid(),kind:"bead",name,usageStatus:"未用",beadGroup,subtype,
    hardness:isHardnessGroup(beadGroup)?hardness:"",shape:options.shape||"",
    purchaseType:(options.unit||p.transferUnit||"串")==="串"?"strand":"loose",unit:options.unit||p.transferUnit||"串",qty,initialQty:qty,unitCost:cost,
    source:product.source||"",purchaseDate:today(),spec:product.spec||"",
    image:product.image||"",notes:product.notes||"",weight:0,
    grade:"普通",flaw:"",marketGram:0,suggestedPrice:0,
    isWelfare:false,sourceProductId:product.id,linkedProductId:product.id,
    createdAt:new Date().toISOString()
   };
   state.materials.push(m);
   product.linkedMaterialId=m.id;
  }
  product.stock=round(Number(product.stock)-qty,6);
  product.producedQty=round(Number(product.producedQty)-qty,6);
  if(Number(product.producedQty)<0||Number(product.stock)<0)throw Error("成品剩余库存不足，无法转换");
  transferLog("product-to-material",m,product,qty,cost,product.source||"");
  return {qty,material:m,product,cost};
 });
 return result;
}
function openToProduct(id){
 const m=mat(id);if(!canToProduct(m)){toast("请选择完整素串或名称带「时来运转／挂件」的物料");return}
 const linked=linkedProduct(m);
 const body='<input name="transferId" type="hidden" value="'+attr(id)+'">'+
 '<div class="info">从物料库存转为外购可售成品。原进货成本 '+money(m.unitCost)+'/'+esc(m.unit)+'，现有 '+fmt(m.qty)+' '+esc(m.unit)+'；本次转出多少，物料库存就减少多少。转完后从物料列表隐藏，历史记录仍保留。</div>'+
 num("transferQty","本次上架数量（"+m.unit+"）",Math.floor(Number(m.qty)),{min:1,step:1})+
 (linked?'<div class="info">将转回关联成品「'+esc(linked.name)+'」，售价沿用原成品记录；已售出数量不受影响。</div>':
 field("transferProductName","成品名称",m.name,{required:true})+
 num("transferSalePrice","拟售单价（元，可填0）",m.suggestedPrice??0,{min:0,step:"any",required:true}))+
 '<div class="hint">这是库存位置的转换，不会新增采购成本，也不会当作销售。未售完的成品可切回物料后再拆串 DIY。</div>';
 openModal("物料 → 可售成品",body,"save-transfer-to-product","确认转为成品");
}
function openToMaterial(id){
 const p=prod(id);if(!canToMaterial(p)){toast("请选择有未售出库存的外购成品");return}
 const linked=linkedMaterial(p);
 const group=inferStoneClass(p.name);
 const body='<input name="transferId" type="hidden" value="'+attr(id)+'">'+
 '<div class="info">只转移尚未售出的现货。当前成品 '+fmt(p.stock)+' 件，原进价 '+money(p.buyPrice)+'/件。原材料计量单位：'+esc(linked?.unit||p.transferUnit||'串')+'。转回后可以作为物料使用；整串仍可继续「拆串转颗」。</div>'+
 num("transferQty","本次转回件数",p.stock,{min:1,step:1})+
 (linked?'<div class="info">转回已有物料「'+esc(linked.name)+'」，无需重复录入。已售成品和成交记录不会改变。</div>':
 field("transferMaterialName","物料名称",p.name,{required:true})+
 sel("transferUnit","库存单位",p.transferUnit||"串",[["串","串"],["个","个"],["颗","颗"],["件","件"],["枚","枚"],["条","条"],["对","对"],["片","片"],["只","只"]])+
 sel("transferBeadGroup","珠子大类",group,groupOpts)+
 field("transferSubtype","珠子品类",p.subtype||p.name,{required:true})+
 sel("transferHardness","硬度（晶石/玉石必选）","",[["","请选择"],["高硬度","高硬度"],["低硬度","低硬度"]]))+
 '<div class="hint">操作会将成品库存减少对应件数，并形成保留进价、图片和采购渠道的整串物料记录；可以随时再转回可售成品。</div>';
 openModal("可售成品 → 物料",body,"save-transfer-to-material","确认转为物料");
}
async function saveToProduct(){
 const root=document.querySelector("#editor");if(!root)throw Error("转换表单未打开");
 const id=root.querySelector('[name="transferId"]')?.value,qty=root.querySelector('[name="transferQty"]')?.value;
 const m=mat(id),existing=linkedProduct(m);
 const opts=existing?{}:{name:root.querySelector('[name="transferProductName"]')?.value,
  price:root.querySelector('[name="transferSalePrice"]')?.value};
 const result=await toProduct(id,qty,opts);
 await window.LedgerDrafts?.completed?.();closeModal();ui.tab="products";render();
 toast("已将 "+result.qty+result.material.unit+"转成可售成品，采购成本保持 "+money(result.cost)+"/件");
}
async function saveToMaterial(){
 const root=document.querySelector("#editor");if(!root)throw Error("转换表单未打开");
 const id=root.querySelector('[name="transferId"]')?.value,qty=root.querySelector('[name="transferQty"]')?.value,
 p=prod(id),existing=linkedMaterial(p);
 const opts=existing?{}:{
  name:root.querySelector('[name="transferMaterialName"]')?.value,
  unit:root.querySelector('[name="transferUnit"]')?.value,
  beadGroup:root.querySelector('[name="transferBeadGroup"]')?.value,
  subtype:root.querySelector('[name="transferSubtype"]')?.value,
  hardness:root.querySelector('[name="transferHardness"]')?.value};
 const result=await toMaterial(id,qty,opts);
 await window.LedgerDrafts?.completed?.();closeModal();ui.tab="materials";render();
 toast("已将 "+result.qty+" 件转回物料（"+result.material.unit+"），原采购单价保持 "+money(result.cost)+"/"+result.material.unit);
}
function pendingNamedItems(){
 return state.materials.filter(m=>keywordCandidate(m)&&Number(m.qty)>=1&&!m.legacyStock);
}
function namedCount(){return suggestedCandidates().length;}
function openSuggested(){
 const candidates=pendingNamedItems();
 if(!candidates.length){toast("目前没有需要整理的时来运转或挂件物料");return}
 const body='<div class="info">找到 '+candidates.length+' 条名称含「时来运转」或「挂件」的物料。勾选确认后，将其当前整笔可用库存移动到「外购可售成品」。原采购记录仍保留在账本中，转完库存的物料不再占用物料列表。请取消勾选你仍想留作DIY配件的项目。</div>'+
 '<div class="sellable-review">'+candidates.map(m=>{
  const ok=canToProduct(m)&&Number.isInteger(Number(m.qty));
  const linked=linkedProduct(m);
  const suggested=linked?Number(linked.price||0):Number(m.suggestedPrice||0);
  return '<div class="sellable-review-row" data-sellable-row>'+
   '<label class="sellable-review-head"><input type="checkbox" data-sellable-id="'+attr(m.id)+'" '+(ok?'checked':'disabled')+'>'+
   imgTag(m.image,"物料")+'<span><strong>'+esc(m.name)+'</strong><small>现有 '+fmt(m.qty)+' '+esc(m.unit||'单位')+' · 采购单价 '+money(m.unitCost)+'</small>'+
   '<small>'+esc(m.spec||"")+(linked?' · 已有对应成品，将并入原批次':'')+'</small></span></label>'+
   (ok?'<label class="sellable-review-price">拟售单价（元） <input type="number" class="input" data-sellable-price min="0" step="any" value="'+attr(suggested)+'" '+(linked?'disabled':'')+'></label>':
   '<div class="warning">该记录无法直接转换（可能是成本未确认、计量单位不适合或库存数量非整数）。请先单独核对。</div>')+
   '</div>';
 }).join('')+'</div>'+
 '<p class="hint">每个勾选项目将按原库存单位转成对应件数，不自动拆珠，不新增采购成本，也不会修改已售出的成品。全部成功后才保存；任何一条不符合要求则全部不转换。</p>';
 openModal("整理时来运转 / 挂件为成品",body,"save-sellable-suggestions","确认所选物料转成品");
}
async function saveSuggested(){
 const form=document.querySelector("#editor");if(!form)throw Error("整理表单未打开");
 const items=[...form.querySelectorAll("[data-sellable-id]:checked")].map(input=>{
  const row=input.closest("[data-sellable-row]");
  return {id:input.dataset.sellableId,price:row?.querySelector("[data-sellable-price]")?.value??""};
 });
 if(!items.length)throw Error("请至少勾选一条要转成品的记录");
 const result=await convertSuggested(items);
 await window.LedgerDrafts?.completed?.();
 closeModal();ui.tab="products";render();
 toast("已将 "+result.length+" 条物料转为可售成品。原进价、图片和来源不变，转出的物料不再显示在库存列表。");
}
function historyHtml(){
 const records=Array.isArray(state.inventoryTransfers)?state.inventoryTransfers:[];
 if(!records.length)return "";
 return '<details class="panel" style="padding:12px;margin-bottom:10px"><summary>整串物料 / 可售成品切换记录（'+records.length+'笔）</summary>'+
 '<div class="list" style="margin-top:10px">'+records.slice(-30).reverse().map(t=>
 '<div class="item"><div class="item-body"><strong>'+esc(t.direction==="material-to-product"?"物料 → 可售成品":"可售成品 → 物料")+'</strong>'+
 '<div class="meta">'+esc(t.materialName||"")+" / "+esc(t.productName||"") +' · '+fmt(t.qty)+esc(t.unit||'串')+' · 原成本 '+money(t.unitCost)+'/'+esc(t.unit||'串')+'</div>'+
 '<div class="meta">'+esc(new Date(t.date).toLocaleString("zh-CN"))+'</div></div></div>'
 ).join("")+'</div></details>';
}
window.IntactStrandTransfer={canToProduct,canToMaterial,isTransferLinkedMaterial,isTransferLinkedProduct,
 toProduct,toMaterial,convertSuggested,suggestedCandidates,pendingNamedItems,namedCount,isFullyTransferred,openSuggested,saveSuggested,openToProduct,openToMaterial,saveToProduct,saveToMaterial,historyHtml,isBusy:()=>busy};
})();