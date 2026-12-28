import { Metadata } from 'next';

const title = '星灯小屋 · Open Agent World';
const metadata: Metadata = {
  title: { default: title, template: '%s · ' + title },
  description: '和你的 3D 伙伴说说话，在属于你们的小屋里共度一段时光。',
  appleWebApp: { statusBarStyle: 'black-translucent', title },
  icons: { icon: '/icons/starhome.svg' },
};
export default metadata;
