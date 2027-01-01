// Get a quote: the shop, as a page of the flight. The price list and its bag live in home/shop, and /quote/ shows the same shop on its own.
import { PROFILE } from '../../content.js';
import { shopHtml } from '../../shop/shelves.js';
import { shop } from '../../shop/shop.js';
import { heading, onward, part } from './html.js';

const LEAD = 'Choose a start. Add what it should do. Send me the bag.';

export const quotePage = {
  name: 'Get a quote', chapter: 'end',
  html: (calm) => heading('Get a quote', LEAD) + part('shop', shopHtml({ email: PROFILE.email, calm })) + onward('work', 'All projects'),
  // the bag stands in the dialog itself: the words move while a page opens, and a fixed panel inside them would move along
  opened(words) { shop(words, { email: PROFILE.email, dock: words.closest('dialog') || words }); },
};
