import logo from './brand/menu.png';
import font from './brand/cairo.woff2';
import worker, { MenuStore } from './worker.mjs';
export { MenuStore };
export default {
  scheduled(event, env, context) {
    return worker.scheduled(event, env, context);
  },
  fetch(request, env, context) {
    return worker.fetch(request, { ...env, BRAND_LOGO: logo, BRAND_FONT: font }, context);
  },
};
