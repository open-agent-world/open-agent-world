import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import chat from './default/chat';
import common from './default/common';
import dance from './default/dance';
import role from './default/role';

void i18n.use(initReactI18next).init({
  lng: 'zh-CN',
  resources: { 'zh-CN': { chat, common, dance, role } },
  interpolation: { escapeValue: false },
});
