import { forward } from "../lib/forward.js";
export default async function (query) { await forward({pre_checkout_query:query}); }
