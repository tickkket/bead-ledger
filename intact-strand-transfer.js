/* v76: move intact purchased strands between materials and sellable products.
 * Transfers are not purchases or sales. Every movement preserves unit cost,
 * images, source lineage and a durable audit record. Handmade compositions are excluded.
 */
(function(){
"use strict";
let busy=false;
const whole=x=>Number.isSafeInteger(Number(x))&&Number(x)>0?Number(x):null;
const mat=id=>state.materials.find(m=>m.id===id);
const prod=id=>state.products.find(p=>p.id===id);
const canToProduct=m=>!!m&&!m.legacyStock&&m.kind==="bead"&&m.unit==="串"&&Number.isFinite(Number(m.qty))&&Number(m.qty)>=1&&!m.historicalCostUnknown;
const canToMaterial=p=>!!p&&p.type==="out"&&Number.isInteger(Number(p.stock))&&Number(p.stock)>0&&Number.isFinite(Number(p.buyPrice))&&!p.cost?.unknownMaterialCost;
const linkedProduct=m=>m&&(prod(m.linkedProductId)||prod(m.sourceProductId))||null;
const linkedMaterial=p=>p&&mat(p.linkedMaterialId)||null;
const isTransferLinkedMaterial=m=>!!(m&&(m.linkedProductId||m.sourceProductId));
const isTransferLinkedProduct=p=>!!(p&&p.linkedMaterialId);
function qtyCheck(value,available){
 const q=whole(value);
 if(q===null||q>Number(available))throw Error("请填写本次切换的整串数量（正整数，不得超过现有库存 "+Number(available)+" 串）");
 return q;
}
function moneyCost(x){return Number.isFinite(Number(x))?round(Number(x),8):NaN}
function sameCost(a,b){return Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-7}
function transferLog(direction,material,product,qty,unitCost,origin){
 state.inventoryTransfers=Array.isArray(state.inventoryTransfers)?state.inventoryTransfers:[];
 state.inventoryTransfers.push({id:uid(),date:new Date().toISOString(),direction,
  qty,materialId:material.id,productId:product.id,materialName:material.name,productName:product.name,
  unitCost,reference:origin||"",note:direction==="material-to-product"?"整串物料转成可售成品":"未售成品转回整串物料"});
}
async function transact(fn){
 if(busy||window.StrandSplit?.isBusy?.())throw Error("另一个库存转换正在保存，请先完成");
 busy=true;const snapshot=structuredClone(state);
 try{const result=fn();await persist();return result;}
 catch(err){state=snapshot;throw err}
 finally{busy=false}
}
async function toProduct(id,number,options={}){
 const m=mat(id);
 if(!canToProduct(m))throw Error("只有未拆开、库存大于0的整串珠子物料才能作为成品上架");
 const qty=qtyCheck(number,m.qty),cost=moneyCost(m.unitCost);
 if(!Number.isFinite(cost)||cost<0)throw Error("原进价无效，不能转换");
 const result=await transact(()=>{
  const original=mat(id),old=linkedProduct(original);
  if((original.linkedProductId||original.sourceProductId)&&(!old||old.type!=="out"))
   throw Error("关联的原始成品记录不存在，不能另建新批次，请先检查台账");
  if(old){
   if(old.linkedMaterialId!==original.id)throw Error("库存来源不一致，不能合并成品");
   if(!sameCost(moneyCost(old.buyPrice),cost))throw Error("成品与整串成本不一致，不能合并");
   old.stock=round(Number(old.stock)+qty,6);
   old.producedQty=round(Number(old.producedQty)+qty,6);
  }else{
   const name=String(options.name||original.name||"").trim();
   const selling=Number(options.price);
   if(!name)throw Error("请填写用于上架的成品名称");
   if(!Number.isFinite(selling)||selling<0)throw Error("请输入有效的成品售价（可填0）");
   const created={id:uid(),type:"out",name,usageStatus:"未用",price:selling,
    buyPrice:cost,cost:{unit:cost,material:cost,labor:0,stall:0,tool:0},
    producedQty:qty,stock:qty,source:original.source||"",notes:original.notes||"",
    image:original.image||"",sameOnline:false,
    linkedMaterialId:original.id,transferOrigin:"intact-strand",createdAt:new Date().toISOString(),
    spec:original.spec||"",subtype:original.subtype||"",beadGroup:original.beadGroup||""
   };
   state.products.push(created);
   original.linkedProductId=created.id;
  }
  original.qty=round(Number(original.qty)-qty,6);
  const product=linkedProduct(original);
  transferLog("material-to-product",original,product,qty,cost,original.source||"");
  return {qty,material:original,product,cost};
 });
 return result;
}
async function toMaterial(id,number,options={}){
 const p=prod(id);
 if(!canToMaterial(p))throw Error("只能把尚未售出的外购成品转成素串物料；已售件数不能退回");
 const qty=qtyCheck(number,p.stock),cost=moneyCost(p.buyPrice);
 const result=await transact(()=>{
  const product=prod(id);
  let m=linkedMaterial(product);
  if(product.linkedMaterialId&&!m)throw Error("关联的原始物料记录不存在，不能重新生成重复库存");
  if(m){
   if(m.unit!=="串"||m.kind!=="bead")throw Error("关联物料不是按串管理，无法安全转回");
   if(!sameCost(moneyCost(m.unitCost),cost))throw Error("成品与物料采购成本不一致，不能转回");
   m.qty=round(Number(m.qty)+qty,6);
  }else{
   const name=String(options.name||product.name||"").trim();
   const beadGroup=String(options.beadGroup||inferStoneClass(name));
   const subtype=String(options.subtype||name).trim();
   const hardness=String(options.hardness||"");
   if(!name||!subtype)throw Error("请填写物料名称和珠子品类");
   if(!STONE_CLASS_NAMES.includes(beadGroup))throw Error("请选择正确的珠子大类");
   if(isHardnessGroup(beadGroup)&&!HARDNESS_VALUES.has(hardness))throw Error("晶石或玉石需要选择高硬度或低硬度");
   m={id:uid(),kind:"bead",name,usageStatus:"未用",beadGroup,subtype,
    hardness:isHardnessGroup(beadGroup)?hardness:"",shape:options.shape||"",
    purchaseType:"strand",unit:"串",qty,initialQty:qty,unitCost:cost,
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
 const m=mat(id);if(!canToProduct(m)){toast("请选择库存按串管理的完整素串");return}
 const linked=linkedProduct(m);
 const body='<input name="transferId" type="hidden" value="'+attr(id)+'">'+
 '<div class="info">从整串物料转为外购可售成品。原进货成本 '+money(m.unitCost)+'/串，现有 '+fmt(m.qty)+' 串；本次转出多少串，物料库存就减少多少串。</div>'+
 num("transferQty","本次上架几串",1,{min:1,step:1})+
 (linked?'<div class="info">将转回关联成品「'+esc(linked.name)+'」，售价沿用原成品记录；已售出数量不受影响。</div>':
 field("transferProductName","成品名称",m.name,{required:true})+
 num("transferSalePrice","拟售单价（元，可填0）",m.suggestedPrice??0,{min:0,step:"any",required:true}))+
 '<div class="hint">这是库存位置的转换，不会新增采购成本，也不会当作销售。未售完的成品可切回物料后再拆串 DIY。</div>';
 openModal("整串物料 → 可售成品",body,"save-transfer-to-product","确认转为成品");
}
function openToMaterial(id){
 const p=prod(id);if(!canToMaterial(p)){toast("请选择有未售出库存的外购成品");return}
 const linked=linkedMaterial(p);
 const group=inferStoneClass(p.name);
 const body='<input name="transferId" type="hidden" value="'+attr(id)+'">'+
 '<div class="info">仅转移未售出的整串。当前成品现货 '+fmt(p.stock)+' 件，原进价 '+money(p.buyPrice)+'/件。每转回1件，就成为1串物料，可再使用「拆串转颗」。</div>'+
 num("transferQty","本次转回几串",1,{min:1,step:1})+
 (linked?'<div class="info">转回已有物料「'+esc(linked.name)+'」，无需重复录入。已售成品和成交记录不会改变。</div>':
 field("transferMaterialName","素串物料名称",p.name,{required:true})+
 sel("transferBeadGroup","珠子大类",group,groupOpts)+
 field("transferSubtype","珠子品类",p.subtype||p.name,{required:true})+
 sel("transferHardness","硬度（晶石/玉石必选）","",[["","请选择"],["高硬度","高硬度"],["低硬度","低硬度"]]))+
 '<div class="hint">操作会将成品库存减少对应件数，并形成保留进价、图片和采购渠道的整串物料记录；可以随时再转回可售成品。</div>';
 openModal("外购成品 → 素串物料",body,"save-transfer-to-material","确认转为物料");
}
async function saveToProduct(){
 const root=document.querySelector("#editor");if(!root)throw Error("转换表单未打开");
 const id=root.querySelector('[name="transferId"]')?.value,qty=root.querySelector('[name="transferQty"]')?.value;
 const m=mat(id),existing=linkedProduct(m);
 const opts=existing?{}:{name:root.querySelector('[name="transferProductName"]')?.value,
  price:root.querySelector('[name="transferSalePrice"]')?.value};
 const result=await toProduct(id,qty,opts);
 await window.LedgerDrafts?.completed?.();closeModal();ui.tab="products";render();
 toast("已将 "+result.qty+" 串转成可售成品，采购成本保持 "+money(result.cost)+"/件");
}
async function saveToMaterial(){
 const root=document.querySelector("#editor");if(!root)throw Error("转换表单未打开");
 const id=root.querySelector('[name="transferId"]')?.value,qty=root.querySelector('[name="transferQty"]')?.value,
 p=prod(id),existing=linkedMaterial(p);
 const opts=existing?{}:{
  name:root.querySelector('[name="transferMaterialName"]')?.value,
  beadGroup:root.querySelector('[name="transferBeadGroup"]')?.value,
  subtype:root.querySelector('[name="transferSubtype"]')?.value,
  hardness:root.querySelector('[name="transferHardness"]')?.value};
 const result=await toMaterial(id,qty,opts);
 await window.LedgerDrafts?.completed?.();closeModal();ui.tab="materials";render();
 toast("已将 "+result.qty+" 串转回物料，原采购单价保持 "+money(result.cost)+"/串");
}
function historyHtml(){
 const records=Array.isArray(state.inventoryTransfers)?state.inventoryTransfers:[];
 if(!records.length)return "";
 return '<details class="panel" style="padding:12px;margin-bottom:10px"><summary>整串物料 / 可售成品切换记录（'+records.length+'笔）</summary>'+
 '<div class="list" style="margin-top:10px">'+records.slice(-30).reverse().map(t=>
 '<div class="item"><div class="item-body"><strong>'+esc(t.direction==="material-to-product"?"物料 → 可售成品":"可售成品 → 物料")+'</strong>'+
 '<div class="meta">'+esc(t.materialName||"")+" / "+esc(t.productName||"")+' · '+fmt(t.qty)+'串 · 原成本 '+money(t.unitCost)+'/串</div>'+
 '<div class="meta">'+esc(new Date(t.date).toLocaleString("zh-CN"))+'</div></div></div>'
 ).join("")+'</div></details>';
}
window.IntactStrandTransfer={canToProduct,canToMaterial,isTransferLinkedMaterial,isTransferLinkedProduct,
 toProduct,toMaterial,openToProduct,openToMaterial,saveToProduct,saveToMaterial,historyHtml,isBusy:()=>busy};
})();