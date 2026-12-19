import test from "node:test";
import assert from "node:assert/strict";
import {hostedUrl,paymentBody,paymentState} from "../lib/yookassa.mjs";
const order="0c1c1bbf-ab2d-44ef-bebc-d5cbc6e1e15f";
const body=paymentBody(order,"https://example.test");
const paid={id:"2b1c1bbf-ab2d-44ef-bebc-d5cbc6e1e15a",status:"succeeded",paid:true,test:true,amount:body.amount,metadata:body.metadata,recipient:{account_id:"123"}};
test("price and destination are set by the server, not the customer",()=>{
 assert.deepEqual(body.amount,{currency:"RUB",value:"490.00"});
 assert.equal(body.confirmation.return_url,"https://example.test/order/result?id="+order);
 assert.equal(body.confirmation.type,"redirect");
 assert.equal(body.metadata.ismagic_order,order);
 assert.equal(Object.hasOwn(body,"payment_method_data"),false);
});
test("only provider checkout URLs pass",()=>{
 assert.equal(hostedUrl("https://yoomoney.ru/test"),"https://yoomoney.ru/test");
 assert.equal(hostedUrl("https://checkout.yookassa.ru/test"),"https://checkout.yookassa.ru/test");
 for(const bad of ["javascript:alert(1)","https://yoomoney.ru.bad.test","http://yoomoney.ru/a","https://evil.test@yoomoney.ru/a","https://yoomoney.ru:8443/a","https://example.test"]) assert.equal(hostedUrl(bad),null);
});
test("provider status, paid flag, shop, amount, mode and order must match",()=>{
 assert.equal(paymentState(paid,order,"123",true),"paid");
 for(const v of [{test:false},{paid:false},{amount:{value:"490.01",currency:"RUB"}},{amount:{value:"490.00",currency:"USD"}},{metadata:{ismagic_order:"other"}},{recipient:{account_id:"456"}},{id:"wrong"},{status:"waiting_for_capture"}]){
  assert.equal(paymentState({...paid,...v},order,"123",true),null);
 }
 assert.equal(paymentState({...paid,status:"canceled",paid:false},order,"123",true),"canceled");
 assert.equal(paymentState({...paid,status:"pending",paid:false},order,"123",true),"pending");
 assert.equal(paymentState(null,order,"123",true),null);
});
