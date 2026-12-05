import logo from './brand/menu.png';
import font from './brand/cairo.woff2';
import worker, { MenuStore } from './worker.mjs';
export { MenuStore };
export default {
  fetch(request, env, context) {
    return worker.fetch(request, { ...env, BRAND_LOGO: logo, BRAND_FONT: font }, context);
  },
};
