(function (global) {
  const registry = Object.create(null);
  function register(path, definition) {
    if (!path || !definition || typeof definition !== 'object') throw new Error('Definição facial inválida.');
    registry[path] = Object.freeze(Object.assign({}, definition));
  }
  function renderSvg(path, options) {
    const definition = registry[path];
    if (!definition) throw new Error('Módulo facial não registrado: ' + path);
    const settings = options || {};
    const style = settings.style || {};
    const eyes = definition.eyes || 'normal';
    const brows = definition.brows || 'soft';
    const mouth = definition.mouth || 'smile';
    const iris = style.iris || '#64748b';
    const line = style.line || '#172033';
    const eyeScale = Math.max(0.65, Math.min(1.35, Number(style.eyeScale) || 1));
    const spacing = Math.max(0.8, Math.min(1.2, Number(style.eyeSpacing) || 1));
    const browWeight = Math.max(0.75, Math.min(1.7, Number(style.browWeight) || 1));
    const mouthScale = Math.max(0.7, Math.min(1.4, Number(style.mouthScale) || 1));
    const pupilScale = Math.max(0.75, Math.min(1.3, Number(style.pupilScale) || 1));
    const eyeY = 154;
    const leftX = 256 - 88 * spacing;
    const rightX = 256 + 88 * spacing;
    const gazeX = settings.facing.indexOf('left') >= 0 ? 19 : settings.facing.indexOf('right') >= 0 ? -19 : 0;
    const gazeY = settings.facing.indexOf('up') === 0 ? -13 : settings.facing.indexOf('down') === 0 ? 13 : 0;
    const pupilRadius = 24 * eyeScale * pupilScale;
    const irisRadius = 31 * eyeScale;
    const eyeRx = 54 * eyeScale;
    const eyeRy = (eyes === 'wide' || eyes === 'bright' || eyes === 'round' ? 73 : eyes === 'narrow' ? 47 : eyes === 'small' ? 52 : 63) * eyeScale;
    let eyeMarkup = '';
    if (settings.blink && eyes !== 'sunglasses') {
      eyeMarkup = '<path d="M ' + (leftX - 48) + ' ' + eyeY + ' Q ' + leftX + ' ' + (eyeY + 25) + ' ' + (leftX + 48) + ' ' + eyeY + ' M ' + (rightX - 48) + ' ' + eyeY + ' Q ' + rightX + ' ' + (eyeY + 25) + ' ' + (rightX + 48) + ' ' + eyeY + '" fill="none" stroke="' + line + '" stroke-width="15" stroke-linecap="round"/>';
    } else if (eyes === 'closed') {
      eyeMarkup = '<path d="M ' + (leftX - 48) + ' ' + eyeY + ' Q ' + leftX + ' ' + (eyeY + 25) + ' ' + (leftX + 48) + ' ' + eyeY + ' M ' + (rightX - 48) + ' ' + eyeY + ' Q ' + rightX + ' ' + (eyeY + 25) + ' ' + (rightX + 48) + ' ' + eyeY + '" fill="none" stroke="' + line + '" stroke-width="15" stroke-linecap="round"/>';
    } else if (eyes === 'sunglasses') {
      eyeMarkup = '<path d="M ' + (leftX - 64) + ' 112 Q ' + leftX + ' 91 ' + (leftX + 64) + ' 112 L ' + (leftX + 53) + ' 173 Q ' + leftX + ' 192 ' + (leftX - 53) + ' 173 Z M ' + (rightX - 64) + ' 112 Q ' + rightX + ' 91 ' + (rightX + 64) + ' 112 L ' + (rightX + 53) + ' 173 Q ' + rightX + ' 192 ' + (rightX - 53) + ' 173 Z" fill="#172033" stroke="#090e18" stroke-width="13" stroke-linejoin="round"/><path d="M ' + (leftX - 28) + ' 124 l 28 -8 M ' + (rightX - 28) + ' 124 l 28 -8" stroke="#dce7f3" stroke-width="8" stroke-linecap="round" opacity=".75"/>';
    } else {
      eyeMarkup = '<g><ellipse cx="' + leftX + '" cy="' + eyeY + '" rx="' + eyeRx + '" ry="' + eyeRy + '" fill="#fffdf9" stroke="' + line + '" stroke-width="12"/><ellipse cx="' + rightX + '" cy="' + eyeY + '" rx="' + eyeRx + '" ry="' + eyeRy + '" fill="#fffdf9" stroke="' + line + '" stroke-width="12"/><circle cx="' + (leftX + gazeX) + '" cy="' + (eyeY + 3 + gazeY) + '" r="' + irisRadius + '" fill="' + iris + '"/><circle cx="' + (rightX + gazeX) + '" cy="' + (eyeY + 3 + gazeY) + '" r="' + irisRadius + '" fill="' + iris + '"/><circle cx="' + (leftX + gazeX + 3) + '" cy="' + (eyeY - 2 + gazeY) + '" r="' + pupilRadius + '" fill="#111827"/><circle cx="' + (rightX + gazeX + 3) + '" cy="' + (eyeY - 2 + gazeY) + '" r="' + pupilRadius + '" fill="#111827"/><circle cx="' + (leftX + gazeX - 9) + '" cy="' + (eyeY - 14 + gazeY) + '" r="9" fill="#ffffff"/><circle cx="' + (rightX + gazeX - 9) + '" cy="' + (eyeY - 14 + gazeY) + '" r="9" fill="#ffffff"/><circle cx="' + (leftX + gazeX + 12) + '" cy="' + (eyeY + 13 + gazeY) + '" r="4.5" fill="#ffffff" opacity=".9"/><circle cx="' + (rightX + gazeX + 12) + '" cy="' + (eyeY + 13 + gazeY) + '" r="4.5" fill="#ffffff" opacity=".9"/></g>';
      if (eyes === 'relaxed' || eyes === 'sad') {
        eyeMarkup += '<path d="M ' + (leftX - 60) + ' 118 Q ' + leftX + ' 82 ' + (leftX + 60) + ' 118 M ' + (rightX - 60) + ' 118 Q ' + rightX + ' 82 ' + (rightX + 60) + ' 118" fill="#fffdf9" stroke="' + line + '" stroke-width="9"/>';
      }
    }
    let lashMarkup = '';
    if (style.eyelashes && eyes !== 'closed' && eyes !== 'sunglasses') {
      lashMarkup = '<path d="M ' + (leftX - 43) + ' 102 l -12 -17 M ' + (leftX - 17) + ' 88 l -3 -20 M ' + (leftX + 12) + ' 87 l 7 -18 M ' + (rightX - 12) + ' 87 l -7 -18 M ' + (rightX + 17) + ' 88 l 3 -20 M ' + (rightX + 43) + ' 102 l 12 -17" fill="none" stroke="' + line + '" stroke-width="8" stroke-linecap="round"/>';
    }
    let browMarkup = '';
    const browY = brows === 'angry' || brows === 'stern' ? 82 : brows === 'raised' || brows === 'curious' ? 58 : 70;
    if (brows === 'angry' || brows === 'stern') {
      browMarkup = '<path d="M ' + (leftX - 65) + ' ' + (browY - 18) + ' Q ' + leftX + ' ' + (browY + 12) + ' ' + (leftX + 59) + ' ' + (browY + 27) + ' M ' + (rightX - 59) + ' ' + (browY + 27) + ' Q ' + rightX + ' ' + (browY + 12) + ' ' + (rightX + 65) + ' ' + (browY - 18) + '" stroke="' + line + '" stroke-width="' + (13 * browWeight) + '" fill="none" stroke-linecap="round"/>';
    } else if (brows === 'raised' || brows === 'curious' || brows === 'confident') {
      browMarkup = '<path d="M ' + (leftX - 65) + ' ' + browY + ' Q ' + leftX + ' ' + (browY - 42) + ' ' + (leftX + 58) + ' ' + (browY - 3) + ' M ' + (rightX - 58) + ' ' + (browY - 3) + ' Q ' + rightX + ' ' + (browY - 42) + ' ' + (rightX + 65) + ' ' + browY + '" stroke="' + line + '" stroke-width="' + (12 * browWeight) + '" fill="none" stroke-linecap="round"/>';
    } else if (brows !== 'sleepy' && brows !== 'none') {
      browMarkup = '<path d="M ' + (leftX - 62) + ' ' + browY + ' Q ' + leftX + ' ' + (browY - 21) + ' ' + (leftX + 62) + ' ' + browY + ' M ' + (rightX - 62) + ' ' + browY + ' Q ' + rightX + ' ' + (browY - 21) + ' ' + (rightX + 62) + ' ' + browY + '" stroke="' + line + '" stroke-width="' + (11 * browWeight) + '" fill="none" stroke-linecap="round"/>';
    }
    const cheek = style.cheek ? '<ellipse cx="79" cy="228" rx="29" ry="12" fill="' + style.cheek + '" opacity=".36"/><ellipse cx="433" cy="228" rx="29" ry="12" fill="' + style.cheek + '" opacity=".36"/>' : '';
    const mouthY = 266;
    const mouthPaths = {
      smile: 'M 202 254 Q 256 304 310 254',
      smirk: 'M 210 263 Q 270 291 307 248',
      flat: 'M 220 265 Q 256 267 292 265',
      frown: 'M 202 283 Q 256 238 310 283',
      'small-o': 'M 233 263 Q 256 251 279 263',
      gasp: 'M 226 258 Q 256 244 286 258',
      grin: 'M 196 247 Q 256 316 316 247',
      tiny: 'M 238 265 Q 256 279 274 265',
      sad: 'M 204 282 Q 256 240 308 282',
      rest: 'M 231 266 Q 256 269 281 266'
    };
    let mouthMarkup;
    if (settings.talking) {
      const rx = (mouth === 'gasp' ? 34 : mouth === 'grin' ? 31 : 23) * mouthScale;
      const ry = (mouth === 'gasp' ? 38 : mouth === 'grin' ? 31 : 27) * mouthScale;
      const left = 256 - rx;
      const right = 256 + rx;
      const top = mouthY - ry;
      const bottom = mouthY + ry;
      const opening = 'M ' + left + ' ' + mouthY + ' Q 256 ' + (top - 7) + ' ' + right + ' ' + mouthY + ' Q 256 ' + (bottom + 8) + ' ' + left + ' ' + mouthY + ' Z';
      const teeth = definition.teeth === false ? '' : '<path d="M ' + (left + rx * .18) + ' ' + (mouthY - ry * .18) + ' Q 256 ' + (mouthY - ry * .43) + ' ' + (right - rx * .18) + ' ' + (mouthY - ry * .18) + ' L ' + (right - rx * .24) + ' ' + (mouthY + ry * .08) + ' Q 256 ' + (mouthY + ry * .19) + ' ' + (left + rx * .24) + ' ' + (mouthY + ry * .08) + ' Z" fill="#fffdf5"/>';
      const tongue = definition.tongue === false ? '' : '<path d="M ' + (left + rx * .22) + ' ' + (mouthY + ry * .43) + ' Q 256 ' + (bottom + 5) + ' ' + (right - rx * .22) + ' ' + (mouthY + ry * .43) + ' Q 256 ' + (mouthY + ry * .22) + ' ' + (left + rx * .22) + ' ' + (mouthY + ry * .43) + ' Z" fill="#ef8296" stroke="#b94e66" stroke-width="3"/>';
      mouthMarkup = '<path d="' + opening + '" fill="#692b38" stroke="' + line + '" stroke-width="10" stroke-linejoin="round"/>' + teeth + tongue;
    } else {
      const path = mouthPaths[mouth] || mouthPaths.smile;
      mouthMarkup = '<path d="' + path + '" fill="none" stroke="' + line + '" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/>';
    }
    const sleepAccent = definition.sleeping ? '<path d="M 380 48 l 19 -20 l 15 12 l 17 -20" fill="none" stroke="#a6b8d9" stroke-width="8" stroke-linecap="round"/>' : '';
    return '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="360" viewBox="0 0 512 360"><g>' + browMarkup + eyeMarkup + lashMarkup + cheek + mouthMarkup + sleepAccent + '</g></svg>';
  }
  global.SIU2DFaces = Object.freeze({
    register: register,
    has: function (path) { return Boolean(registry[path]); },
    renderSvg: renderSvg,
    getDefinition: function (path) { return registry[path] || null; },
    list: function () { return Object.keys(registry); }
  });
})(window);