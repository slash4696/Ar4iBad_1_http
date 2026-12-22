export function matchesPayment(p, order, test) {
  return Boolean(p?.id && p.id === order.payment_id && p.test === test &&
    p.amount?.value === '490.00' && p.amount.currency === 'RUB' &&
    p.metadata?.order === order.id && p.metadata.attempt === order.attempt &&
    p.paid === true && p.status === 'succeeded');
}

export function paymentBody(order, origin) {
  return {
    amount: {value:'490.00', currency:'RUB'}, capture:true,
    description:'ISMAGIC · 10 кадров · ' + order.id,
    metadata:{order:order.id, attempt:order.attempt},
    confirmation:{type:'redirect',return_url:origin + '/#order'}
  };
}
