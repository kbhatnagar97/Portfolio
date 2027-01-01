// Only for this page served as it lies in the folder. The build writes these words itself and leaves this script out.
import { PROFILE } from '../content.js';
import { shopHtml } from '../shop/shelves.js';

const host = document.querySelector('#quote-page');
if (!host.querySelector('#shop')) host.innerHTML = shopHtml({ email: PROFILE.email, title: true });
document.title = 'Website prices and quote | Kshitij Bhatnagar';
