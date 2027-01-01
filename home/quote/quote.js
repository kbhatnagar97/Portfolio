// The quote page on its own: the price list is in the HTML already, and the shop brings it to life.
import { shop } from '../shop/shop.js';

shop(document.querySelector('#quote-page'), { address: true });
