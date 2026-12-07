import { attachReader } from '../reader';

attachReader(document.querySelector('main')!);
window.__IVIEWER__.renderDrawioImage = async (xml, assetURL) => {
  const { renderImage } = await import('../renderers/drawio');
  return renderImage(xml, document.documentElement.style.colorScheme === 'dark', assetURL, document.documentElement.lang);
};
