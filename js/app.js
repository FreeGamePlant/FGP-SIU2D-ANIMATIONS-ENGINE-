/* FGP SIU2D Animations Engine v4.5.0 — Cinematic animated space background */
(function () {
  'use strict';

  const MANIFEST_URL = 'assets/manifest.json';
  const STORAGE_SCRIPT = 'fgp-siu2d-script-v3';
  const STORAGE_POSITIONS = 'fgp-siu2d-position-map-v6';
  let W = 1080;
  let H = 1920;
  const CHARACTER_SIZE_REDUCTION = 0.9;
  const VIDEO_FORMATS = { '9:16': { width: 1080, height: 1920 }, '16:9': { width: 1920, height: 1080 } };
  const FPS = 30;
  const CHARACTER_TRANSITION_DURATION = 0.45;
  // Cada etapa atravessa a tela em cerca de 8 quadros a 30 FPS.
  const REPLACEMENT_TRANSITION_DURATION = 0.7;
  const SCENE_ENTRY_DURATION = 0.7;
  // Rolling mantém etapas curtas para percorrer os astros intermediários.
  const ROLLING_TRANSITION_DURATION = 0.28;
  // Limite rígido: somente o personagem que sai e o que entra podem ser desenhados juntos.
  const MAX_TRANSITION_CHARACTERS = 2;
  const EXPORT_FINAL_FRAME_HOLD_MS = 1500;
  const IMAGE_LOAD_TIMEOUT_MS = 12000;
  const IMAGE_LOAD_CONCURRENCY = 4;
  // Ordem oficial usada para calcular o percurso e o sentido das transições.
  const CHARACTER_ORDER = [
    'sol', 'sol-ana-branca', 'mercurio', 'venus', 'terra', 'lua', 'deimos', 'fobos',
    'marte', 'ceres', 'jupiter', 'saturno', 'urano', 'netuno', 'plutao',
    'proxima-centauri', 'sagittarius-a'
  ];
  const $ = function (id) { return document.getElementById(id); };
  function updateLineNumbers() {
    const editor = $('script-input');
    const gutter = $('line-numbers');
    if (!editor || !gutter) return;
    const count = Math.max(1, editor.value.split('\\n').length);
    const fragment = document.createDocumentFragment();
    for (let line = 1; line <= count; line += 1) {
      const number = document.createElement('span');
      number.textContent = line;
      fragment.appendChild(number);
    }
    gutter.replaceChildren(fragment);
    gutter.scrollTop = editor.scrollTop;
  }

  const canvas = $('preview-canvas');
  const ctx = canvas.getContext('2d');
  const labCanvas = $('lab-canvas');
  const labCtx = labCanvas.getContext('2d');

  const state = {
    manifest: null, characters: [], byToken: Object.create(null),
    events: [], totalDuration: 0, playhead: 0, playing: false, exporting: false,
    startTime: 0, rafId: 0, activeEventId: null, currentEvent: null,
    imageCache: Object.create(null), imagePromises: Object.create(null), missingAssets: [],
    faceImageCache: Object.create(null), faceImagePromises: Object.create(null),
    positions: Object.create(null), labCharacter: 'terra', labExpression: 'normal',
    recorder: null, recorderChunks: [], exportStream: null,
    exportCancelled: false, exportStopTimer: 0, mediabunnyPromise: null,
    analysisToken: 0
  };

  function normalizeToken(value) {
    return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  function normalizeExpression(value) {
    const token = normalizeToken(value);
    const aliases = {
      NORMAL: 'normal', ASSUSTADO: 'assustado', ASSUSTADA: 'assustada',
      BRABA: 'braba', BRABO: 'brabo', IRRITADA: 'irritada', IRRITADO: 'irritado',
      INTERESSADO: 'interessado', INTERESSADA: 'interessado',
      OCULOS: 'oculos-escuros', OCULOSPRETOS: 'oculos-escuros',
      OCULOSDESOL: 'oculos-escuros', OCULOSESCUROS: 'oculos-escuros',
      CONTENTE: 'contente', DORMINDO: 'dormindo'
    };
    return aliases[token] || String(value || '').trim().toLowerCase().replace(/\s+/g, '-');
  }

  function getCharacter(token) {
    const normalized = normalizeToken(token);
    const aliases = { PLUTO: 'PLUTAO', MERCURY: 'MERCURIO', JUPITER: 'JUPITER' };
    return state.byToken[aliases[normalized] || normalized] || null;
  }

  function resolveExpression(character, expression) {
    if (!character) return undefined;
    let ref = character.expressions[expression];
    if (ref === undefined) {
      const alias = {
        assustada: 'assustado', assustado: 'assustada',
        braba: 'irritada', irritada: 'braba',
        brabo: 'irritado', irritado: 'brabo'
      }[expression];
      if (alias) ref = character.expressions[alias];
    }
    if (ref === undefined && expression !== 'normal') {
      ref = character.expressions.normal;
    }
    if (ref === undefined) return undefined;
    if (ref === null) return null;
    if (typeof ref === 'string' && ref.indexOf('shared:') === 0) {
      return state.manifest.sharedExpressions[ref.slice(7)] || null;
    }
    return ref;
  }

  function stripComment(line) {
    let quote = '';
    let escaped = false;
    for (let i = 0; i < line.length - 1; i += 1) {
      const c = line[i];
      if (escaped) { escaped = false; continue; }
      if (c === '\\') { escaped = true; continue; }
      if (quote) { if (c === quote) quote = ''; continue; }
      if (c === '"' || c === "'") { quote = c; continue; }
      if (c === '/' && line[i + 1] === '/') return line.slice(0, i);
    }
    return line;
  }

  function readString(raw) {
    const value = String(raw || '').trim();
    if (value.length < 2) return null;
    const quote = value[0];
    if ((quote !== '"' && quote !== "'") || value[value.length - 1] !== quote) return null;
    return value.slice(1, -1).replace(/\\n/g, '\n').replace(/\\r/g, '\r')
      .replace(/\\t/g, '\t').replace(/\\(["'\\])/g, '$1');
  }

  function parseDuration(raw) {
    if (raw === undefined || raw === null) return null;
    const n = Number(String(raw).trim().replace(',', '.'));
    return Number.isFinite(n) && n > 0 && n <= 600 ? n : null;
  }

  function estimateSpeechDuration(text) {
    const words = String(text).trim().match(/\S+/g) || [];
    const punctuation = (String(text).match(/[,.!?;:…]/g) || []).length;
    return Math.max(0.75, Math.min(30, words.length / 2.7 + punctuation * 0.12));
  }

  function parseScript(source) {
    const events = [];
    const errors = [];
    const expressions = Object.create(null);
    const directions = Object.create(null);
    const sceneActors = Object.create(null);
    const scenePositions = Object.create(null);
    const sceneScales = Object.create(null);
    const sceneLayers = Object.create(null);
    let sceneMode = false;
    let cameraScale = 1;
    let cameraFocus = { x: W / 2, y: H / 2 };
    let starsEnabled = true;
    let asteroidsEnabled = true;
    let pendingTransition = null;
    let pendingTransitionLine = null;
    state.characters.forEach(function (c) { expressions[c.id] = 'normal'; directions[c.id] = null; });

    function numericValue(raw) {
      const value = Number(String(raw).trim().replace(',', '.'));
      return Number.isFinite(value) ? value : null;
    }

    function scenePosition(characterId) {
      return scenePositions[characterId] || { x: 0.5, y: 0.5 };
    }

    function sceneScale(characterId) {
      return sceneScales[characterId] || 1;
    }

    function snapshotScene() {
      return Object.keys(sceneActors).map(function (id, order) {
        const actor = sceneActors[id];
        return {
          characterId: actor.characterId,
          expression: actor.expression,
          facing: actor.facing,
          x: actor.x,
          y: actor.y,
          scale: actor.scale,
          layer: actor.layer || 0,
          order: order
        };
      }).sort(function (a, b) {
        return a.layer - b.layer || a.order - b.order;
      });
    }

    function pushSceneEvent(type, duration, character, text, facing, lineNumber, sceneEffect) {
      const event = {
        id: events.length,
        characterId: character ? character.id : null,
        characterName: character ? character.name : 'Cena',
        type: type,
        expression: character ? expressions[character.id] || 'normal' : 'normal',
        duration: duration,
        text: text || '',
        facing: facing || 'center',
        lineNumber: lineNumber,
        transition: null,
        transitionDirection: null,
        starsEnabled: starsEnabled,
        asteroidsEnabled: asteroidsEnabled,
        previousEventId: null,
        sceneMode: true,
        sceneActors: snapshotScene(),
        cameraScale: cameraScale,
        cameraFocus: { x: cameraFocus.x, y: cameraFocus.y },
        sceneEffect: sceneEffect || null,
        startTime: 0,
        endTime: 0
      };
      events.push(event);
      return event;
    }

    function updateSceneEnterSnapshot(characterId) {
      for (let index = events.length - 1; index >= 0; index -= 1) {
        const event = events[index];
        if (event.type !== 'scene_enter' || !event.sceneEffect ||
            event.sceneEffect.characterId !== characterId) continue;
        const actor = (event.sceneActors || []).find(function (item) {
          return item.characterId === characterId;
        });
        const current = sceneActors[characterId];
        if (actor && current) {
          actor.expression = current.expression;
          actor.facing = current.facing;
          actor.x = current.x;
          actor.y = current.y;
          actor.scale = current.scale;
          actor.layer = current.layer || 0;
          event.sceneActors.sort(function (a, b) { return a.layer - b.layer; });
        }
        return;
      }
    }

    function addEvent(character, type, expression, duration, text, facing, lineNumber) {
      let previousEvent = events[events.length - 1] || null;
      const characterChanged = Boolean(previousEvent && previousEvent.characterId !== character.id);
      const sameCharacterVisualChange = Boolean(
        previousEvent && !characterChanged && previousEvent.expression !== expression
      );
      const transitionApplies = characterChanged || Boolean(
        pendingTransition && pendingTransition.type === 'suave' && sameCharacterVisualChange
      );

      if (pendingTransition && !transitionApplies) {
        errors.push('Linha ' + pendingTransitionLine + ': TRANSITION exige uma troca de personagem ou uma mudança de expressão do mesmo personagem com "suave".');
      } else if (characterChanged && !pendingTransition) {
        errors.push('Linha ' + lineNumber + ': troca de personagem sem TRANSITION. Use "suave", "replacement", ["Dir"|"Esc"] ou "rolling", ["origem","destino"].');
      }

      function pushEvent(target, targetType, targetExpression, targetDuration, targetText, targetFacing, transitionType, transitionDirection, previous) {
        events.push({
          id: events.length, characterId: target.id, characterName: target.name,
          type: targetType, expression: targetExpression, duration: targetDuration,
          text: targetText || '', facing: targetFacing || 'center', lineNumber: lineNumber,
          transition: transitionType || null,
          transitionDirection: transitionDirection || null,
          starsEnabled: starsEnabled,
          asteroidsEnabled: asteroidsEnabled,
          previousEventId: previous ? previous.id : null,
          startTime: 0, endTime: 0
        });
        return events[events.length - 1];
      }

      if (characterChanged && pendingTransition && pendingTransition.type === 'rolling') {
        const fromId = previousEvent.characterId;
        const fromIndex = CHARACTER_ORDER.indexOf(fromId);
        const toIndex = CHARACTER_ORDER.indexOf(character.id);
        if (pendingTransition.fromId !== fromId || pendingTransition.toId !== character.id) {
          errors.push('Linha ' + pendingTransitionLine + ': os personagens declarados em rolling precisam corresponder ao personagem anterior e ao próximo evento.');
        } else if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) {
          errors.push('Linha ' + pendingTransitionLine + ': não foi possível calcular o percurso entre esses personagens.');
        } else {
          const step = toIndex > fromIndex ? 1 : -1;
          const direction = step > 0 ? 'left' : 'right';
          for (let index = fromIndex + step; index !== toIndex; index += step) {
            const intermediate = state.characters.find(function (item) { return item.id === CHARACTER_ORDER[index]; });
            if (!intermediate) {
              errors.push('Linha ' + pendingTransitionLine + ': personagem intermediário não encontrado na biblioteca.');
              break;
            }
            previousEvent = pushEvent(
              intermediate, 'pausa', expressions[intermediate.id],
              ROLLING_TRANSITION_DURATION, '', 'center',
              'rolling', direction, previousEvent
            );
          }
          pushEvent(character, type, expression, duration, text, facing,
            'rolling', direction, previousEvent);
        }
      } else {
        const direction = characterChanged && pendingTransition ? pendingTransition.direction : null;
        pushEvent(character, type, expression, duration, text, facing,
          transitionApplies && pendingTransition ? pendingTransition.type : null,
          direction, transitionApplies ? previousEvent : null);
      }
      pendingTransition = null;
      pendingTransitionLine = null;
    }

    String(source || '').split(/\r?\n/).forEach(function (original, index) {
      let line = stripComment(original).trim();
      if (!line) return;
      line = line.replace(/[;,]\s*$/, '').trim();

      const transitionMatch = line.match(/^TRANSITION\s*:\s*("(?:\\.|[^"])*"|'(?:\\.|[^'])*')(?:\s*,\s*\[\s*("(?:\\.|[^"])*"|'(?:\\.|[^'])*')\s*(?:,\s*("(?:\\.|[^"])*"|'(?:\\.|[^'])*')\s*)?\])?\s*$/i);
      if (/^TRANSITION\s*:/i.test(line)) {
        if (sceneMode) {
          errors.push('Linha ' + (index + 1) + ': TRANSITION pertence ao modo sequencial. Em cenas simultâneas, use CENA.MOSTRAR e CENA.OCULTAR.');
          return;
        }
        if (pendingTransition) {
          errors.push('Linha ' + (index + 1) + ': TRANSITION duplicado. Uma troca precisa de apenas uma declaração.');
          return;
        }
        if (!events.length) {
          errors.push('Linha ' + (index + 1) + ': TRANSITION não pode aparecer antes do primeiro personagem.');
          return;
        }
        if (!transitionMatch) {
          errors.push('Linha ' + (index + 1) + ': sintaxe inválida para TRANSITION.');
          return;
        }
        const transitionName = normalizeToken(readString(transitionMatch[1]));
        if (transitionName === 'SUAVE' && !transitionMatch[2]) {
          pendingTransition = { type: 'suave', direction: null };
        } else if (transitionName === 'REPLACEMENT' && transitionMatch[2] && !transitionMatch[3]) {
          const direction = normalizeToken(readString(transitionMatch[2]));
          const directions = { ESC: 'left', DIR: 'right' };
          if (!directions[direction]) {
            errors.push('Linha ' + (index + 1) + ': replacement aceita apenas ["Esc"] ou ["Dir"].');
            return;
          }
          pendingTransition = { type: 'replacement', direction: directions[direction] };
        } else if (transitionName === 'ROLLING' && transitionMatch[2] && transitionMatch[3]) {
          const fromCharacter = getCharacter(readString(transitionMatch[2]));
          const toCharacter = getCharacter(readString(transitionMatch[3]));
          if (!fromCharacter || !toCharacter) {
            errors.push('Linha ' + (index + 1) + ': rolling recebeu um personagem que não existe na biblioteca.');
            return;
          }
          pendingTransition = { type: 'rolling', fromId: fromCharacter.id, toId: toCharacter.id };
        } else {
          errors.push('Linha ' + (index + 1) + ': use "suave";, "replacement", ["Esc"|"Dir"]; ou "rolling", ["origem","destino"];');
          return;
        }
        pendingTransitionLine = index + 1;
        return;
      }

      const backgroundMatch = line.match(/^BKG\s*\.\s*STARS\s*:\s*(TRUE|FALSE)\s*;?$/i);
      if (backgroundMatch) {
        starsEnabled = backgroundMatch[1].toUpperCase() === 'TRUE';
        return;
      }

      const match = line.match(/^([A-ZÀ-Ü_]+)\s*\.\s*([A-ZÀ-Ü_]+)\s*:\s*(.*?)\s*$/i);
      if (!match) { errors.push('Linha ' + (index + 1) + ': comando não reconhecido.'); return; }
      const subject = normalizeToken(match[1]);
      const command = normalizeToken(match[2]);
      const raw = match[3].trim();

      if (subject === 'BKG' && command === 'STARS') {
        const value = raw.replace(/;$/, '').trim().toUpperCase();
        if (value !== 'TRUE' && value !== 'FALSE') {
          errors.push('Linha ' + (index + 1) + ': BKG.STARS aceita apenas true ou false.');
          return;
        }
        starsEnabled = value === 'TRUE';
        return;
      }

      if (subject === 'BKG' && command === 'ASTEROIDS') {
        const value = raw.replace(/;$/, '').trim().toUpperCase();
        if (value !== 'TRUE' && value !== 'FALSE') {
          errors.push('Linha ' + (index + 1) + ': BKG.ASTEROIDS aceita apenas true ou false.');
          return;
        }
        asteroidsEnabled = value === 'TRUE';
        return;
      }

      if (subject === 'CENA' && command === 'MOSTRAR') {
        const showMatch = raw.match(/^("(?:\\.|[^"])*"|'(?:\\.|[^'])*')\s*,\s*\[\s*("(?:\\.|[^"])*"|'(?:\\.|[^'])*')\s*\]$/);
        if (!showMatch) {
          errors.push('Linha ' + (index + 1) + ': use CENA.MOSTRAR: "Personagem", ["Esc"|"Dir"]; para definir o lado de entrada.');
          return;
        }
        const character = getCharacter(readString(showMatch[1]));
        const entrySide = normalizeToken(readString(showMatch[2]));
        const entryDirections = { ESC: 'left', DIR: 'right' };
        if (!character || !entryDirections[entrySide]) {
          errors.push('Linha ' + (index + 1) + ': CENA.MOSTRAR precisa de um personagem cadastrado e da origem "Esc" ou "Dir".');
          return;
        }
        if (!sceneMode && events.length) {
          errors.push('Linha ' + (index + 1) + ': CENA.MOSTRAR precisa aparecer antes do primeiro evento para ativar o modo de cenas.');
          return;
        }
        sceneMode = true;
        if (sceneActors[character.id]) {
          errors.push('Linha ' + (index + 1) + ': ' + character.name + ' já está visível na cena.');
          return;
        }
        const position = scenePosition(character.id);
        sceneActors[character.id] = {
          characterId: character.id,
          expression: expressions[character.id] || 'normal',
          facing: 'center',
          x: position.x,
          y: position.y,
          scale: sceneScale(character.id),
          layer: sceneLayers[character.id] || 0
        };
        pushSceneEvent('scene_enter', SCENE_ENTRY_DURATION, character, '', 'center', index + 1, {
          type: 'enter',
          characterId: character.id,
          direction: entryDirections[entrySide]
        });
        return;
      }

      if (subject === 'CENA' && command === 'OCULTAR') {
        const hideMatch = raw.match(/^("(?:\\.|[^"])*"|'(?:\\.|[^'])*')\s*,\s*\[\s*("(?:\\.|[^"])*"|'(?:\\.|[^'])*')\s*\]\s*,\s*("(?:\\.|[^"])*"|'(?:\\.|[^'])*')$/);
        if (!sceneMode) {
          errors.push('Linha ' + (index + 1) + ': CENA.OCULTAR só pode ser usado após ativar o modo de cenas com CENA.MOSTRAR.');
          return;
        }
        if (!hideMatch || normalizeToken(readString(hideMatch[1])) !== 'REPLACEMENT') {
          errors.push('Linha ' + (index + 1) + ': use CENA.OCULTAR: "replacement", ["Esc"|"Dir"], "Personagem";');
          return;
        }
        const exitSide = normalizeToken(readString(hideMatch[2]));
        const exitDirections = { ESC: 'left', DIR: 'right' };
        const character = getCharacter(readString(hideMatch[3]));
        if (!exitDirections[exitSide] || !character) {
          errors.push('Linha ' + (index + 1) + ': CENA.OCULTAR precisa de "Esc" ou "Dir" e de um personagem cadastrado.');
          return;
        }
        if (!sceneActors[character.id]) {
          errors.push('Linha ' + (index + 1) + ': ' + character.name + ' não está visível e não pode ser ocultado.');
          return;
        }
        pushSceneEvent('scene_hide', REPLACEMENT_TRANSITION_DURATION, character, '', 'center', index + 1, {
          type: 'hide',
          characterId: character.id,
          direction: exitDirections[exitSide]
        });
        delete sceneActors[character.id];
        return;
      }

      if (subject === 'NARRATIVE' && command === 'NARRATIVE') {
        const durationValue = raw.replace(/^\[\s*/, '').replace(/\s*\]$/, '');
        const duration = parseDuration(durationValue);
        if (!duration) {
          errors.push('Linha ' + (index + 1) + ': NARRATIVE.NARRATIVE precisa de uma duração positiva, por exemplo NARRATIVE.NARRATIVE: 3.5;');
          return;
        }
        if (sceneMode) {
          pushSceneEvent('narrative', duration, null, '', 'center', index + 1, null);
        } else {
          addEvent({ id: '__narrative__', token: 'NARRATIVE', name: 'Narrative' }, 'narrative', 'normal', duration, '', 'center', index + 1);
        }
        return;
      }

      const character = getCharacter(match[1]);
      if (!character) { errors.push('Linha ' + (index + 1) + ': personagem "' + match[1] + '" não cadastrado.'); return; }

      if (command === 'EXPRESSAO') {
        const value = readString(raw) || raw;
        const expression = normalizeExpression(value);
        if (resolveExpression(character, expression) === undefined) {
          errors.push('Linha ' + (index + 1) + ': expressão "' + expression + '" não cadastrada para ' + character.name + '.');
          return;
        }
        expressions[character.id] = expression;
        if (sceneActors[character.id]) {
          sceneActors[character.id].expression = expression;
          updateSceneEnterSnapshot(character.id);
        }
        return;
      }

      if (command === 'DIRECIONAMENTO') {
        const directionValue = readString(raw) || raw;
        const direction = normalizeToken(directionValue);
        const aliases = { ESQUERDO: 'left', NULO: 'center', DIREITO: 'right' };
        if (aliases[direction]) {
          directions[character.id] = aliases[direction];
          return;
        }
        const target = getCharacter(directionValue);
        if (!target || target.id === character.id) {
          errors.push('Linha ' + (index + 1) + ': DIRECIONAMENTO aceita "esquerdo", "nulo", "direito" ou o nome de outro personagem cadastrado.');
          return;
        }
        const sourcePosition = sceneActors[character.id]
          ? { x: sceneActors[character.id].x, y: sceneActors[character.id].y }
          : scenePosition(character.id);
        const targetPosition = sceneActors[target.id]
          ? { x: sceneActors[target.id].x, y: sceneActors[target.id].y }
          : scenePosition(target.id);
        const dx = targetPosition.x - sourcePosition.x;
        const dy = targetPosition.y - sourcePosition.y;
        if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) {
          errors.push('Linha ' + (index + 1) + ': não foi possível calcular o olhar para ' + target.name + '; ajuste a posição dos personagens.');
          return;
        }
        const angle = Math.atan2(dy, dx) * 180 / Math.PI;
        const sectors = ['right', 'down-right', 'down', 'down-left', 'left', 'up-left', 'up', 'up-right'];
        directions[character.id] = sectors[Math.round(((angle + 360) % 360) / 45) % 8];
        return;
      }

      if (command === 'LAY') {
        const layer = numericValue(raw);
        if (layer === null || !Number.isInteger(layer) || layer < 1 || layer > 999) {
          errors.push('Linha ' + (index + 1) + ': LAY aceita números inteiros entre 1 e 999.');
          return;
        }
        sceneLayers[character.id] = layer;
        if (sceneActors[character.id]) {
          sceneActors[character.id].layer = layer;
          updateSceneEnterSnapshot(character.id);
        }
        return;
      }

      if (command === 'POS') {
        if (!sceneMode) {
          errors.push('Linha ' + (index + 1) + ': POS pertence ao modo de cenas. Ative-o com CENA.MOSTRAR primeiro.');
          return;
        }
        const manual = raw.match(/^(?:10\s*,\s*)?\[\s*(\d+(?:[.,]\d+)?)\s*,\s*(\d+(?:[.,]\d+)?)\s*\]$/);
        let position = null;
        if (manual) {
          const x = numericValue(manual[1]);
          const y = numericValue(manual[2]);
          if (x !== null && y !== null && x >= 0 && x <= W && y >= 0 && y <= H) {
            position = { x: x / W, y: y / H };
          }
        } else {
          const preset = numericValue(raw);
          const presets = {
            1: [0.5, 0.5],
            2: [0.25, 0.5],
            3: [0.75, 0.5],
            4: [0.5, 0.25],
            5: [0.5, 0.75],
            6: [0.75, 0.25],
            7: [0.25, 0.25],
            8: [0.75, 0.75],
            9: [0.25, 0.75]
          };
          if (preset !== null && presets[preset]) position = { x: presets[preset][0], y: presets[preset][1] };
        }
        if (!position) {
          errors.push('Linha ' + (index + 1) + ': POS aceita os presets de 1 a 9, [x, y] ou 10, [x, y], usando pixels no canvas 1080×1920.');
          return;
        }
        scenePositions[character.id] = position;
        if (sceneActors[character.id]) {
          sceneActors[character.id].x = position.x;
          sceneActors[character.id].y = position.y;
          updateSceneEnterSnapshot(character.id);
        }
        return;
      }

      if (command === 'WHT') {
        if (!sceneMode) {
          errors.push('Linha ' + (index + 1) + ': WHT pertence ao modo de cenas. Ative-o com CENA.MOSTRAR primeiro.');
          return;
        }
        const scale = numericValue(raw);
        if (scale === null || scale < 0.1 || scale > 4) {
          errors.push('Linha ' + (index + 1) + ': WHT aceita valores entre 0.1 e 4.0. Use 1.0 como tamanho normal.');
          return;
        }
        sceneScales[character.id] = scale;
        if (sceneActors[character.id]) {
          sceneActors[character.id].scale = scale;
          updateSceneEnterSnapshot(character.id);
        }
        return;
      }

      if (command === 'ZOOM') {
        if (!sceneMode || !sceneActors[character.id]) {
          errors.push('Linha ' + (index + 1) + ': ZOOM exige o modo de cenas e um personagem atualmente visível.');
          return;
        }
        const zoomMatch = raw.match(/^("(?:\\.|[^"])*"|'(?:\\.|[^'])*')\s*,\s*(\d+(?:[.,]\d+)?)\s*,\s*(\d+(?:[.,]\d+)?)(?:\s*,\s*\[\s*(\d+(?:[.,]\d+)?)\s*,\s*(\d+(?:[.,]\d+)?)\s*\])?$/);
        if (!zoomMatch) {
          errors.push('Linha ' + (index + 1) + ': use PERSONAGEM.ZOOM: "+", tempo, velocidade, [x, y] opcional;');
          return;
        }
        const zoomDirection = readString(zoomMatch[1]);
        const duration = parseDuration(zoomMatch[2]);
        const speed = numericValue(zoomMatch[3]);
        if ((zoomDirection !== '+' && zoomDirection !== '-') || !duration || speed === null || speed <= 0 || speed > 20) {
          errors.push('Linha ' + (index + 1) + ': ZOOM aceita "+" ou "-", tempo positivo e velocidade entre 0 e 20.');
          return;
        }
        const actor = sceneActors[character.id];
        const focus = zoomMatch[4] !== undefined
          ? { x: numericValue(zoomMatch[4]), y: numericValue(zoomMatch[5]) }
          : { x: actor.x * W, y: actor.y * H };
        if (!Number.isFinite(focus.x) || !Number.isFinite(focus.y) || focus.x < 0 || focus.x > W || focus.y < 0 || focus.y > H) {
          errors.push('Linha ' + (index + 1) + ': o alvo opcional do ZOOM precisa estar dentro do canvas 1080×1920.');
          return;
        }
        const factor = 1 + (0.1 * speed * duration);
        const fromScale = cameraScale;
        const toScale = Math.max(0.25, Math.min(4, zoomDirection === '+' ? cameraScale * factor : cameraScale / factor));
        const focusSnapshot = { x: focus.x, y: focus.y };
        cameraFocus = focusSnapshot;
        pushSceneEvent('scene_zoom', duration, character, '', 'center', index + 1, {
          type: 'zoom',
          fromScale: fromScale,
          toScale: toScale,
          focus: focusSnapshot
        });
        cameraScale = toScale;
        return;
      }

      if (command === 'OLHAR') {
        errors.push('Linha ' + (index + 1) + ': OLHAR foi substituído por DIRECIONAMENTO. Use "esquerdo", "nulo" ou "direito" antes de cada FALA.');
        return;
      }

      if (command === 'FALA') {
        const speech = raw.match(/^("(?:\\.|[^"])*"|'(?:\\.|[^'])*')(?:\s*@\s*(\d+(?:[.,]\d+)?))?$/);
        if (!speech) { errors.push('Linha ' + (index + 1) + ': use TERRA.FALA: "Olá!" @2.5;'); return; }
        const text = readString(speech[1]);
        if (!String(text || '').trim()) { errors.push('Linha ' + (index + 1) + ': fala vazia.'); return; }
        if (!directions[character.id]) {
          errors.push('Linha ' + (index + 1) + ': direcionamento obrigatório ausente para ' + character.name + '. Declare ' + character.token + '.DIRECIONAMENTO: "esquerdo", "nulo" ou "direito" antes da fala.');
          return;
        }
        const duration = speech[2] ? parseDuration(speech[2]) : estimateSpeechDuration(text);
        if (!duration) { errors.push('Linha ' + (index + 1) + ': duração inválida.'); return; }
        if (sceneMode) {
          if (!sceneActors[character.id]) {
            errors.push('Linha ' + (index + 1) + ': ' + character.name + ' precisa estar visível com CENA.MOSTRAR antes de falar.');
            return;
          }
          sceneActors[character.id].expression = expressions[character.id];
          sceneActors[character.id].facing = directions[character.id];
          pushSceneEvent('fala', duration, character, text, directions[character.id], index + 1, null);
        } else {
          addEvent(character, 'fala', expressions[character.id], duration, text, directions[character.id], index + 1);
        }
        Object.keys(directions).forEach(function (id) { directions[id] = null; });
        return;
      }

      if (command === 'PAUSA') {
        const duration = parseDuration(raw);
        if (!duration) { errors.push('Linha ' + (index + 1) + ': PAUSA precisa de uma duração, por exemplo 1.5.'); return; }
        if (sceneMode) {
          if (!sceneActors[character.id]) {
            errors.push('Linha ' + (index + 1) + ': ' + character.name + ' precisa estar visível com CENA.MOSTRAR antes de receber uma PAUSA.');
            return;
          }
          sceneActors[character.id].expression = expressions[character.id];
          pushSceneEvent('pausa', duration, character, '', 'center', index + 1, null);
        } else {
          addEvent(character, 'pausa', expressions[character.id], duration, '', 'center', index + 1);
        }
        return;
      }

      errors.push('Linha ' + (index + 1) + ': comando "' + match[2] + '" não existe. Use FALA, PAUSA, EXPRESSAO, DIRECIONAMENTO, LAY, POS, WHT, ZOOM, CENA.MOSTRAR, CENA.OCULTAR, TRANSITION, NARRATIVE.NARRATIVE, BKG.STARS ou BKG.ASTEROIDS.');
    });

    if (pendingTransition) {
      errors.push('Linha ' + pendingTransitionLine + ': TRANSITION não foi seguida por um evento de outro personagem.');
    }

    let cursor = 0;
    events.forEach(function (event) { event.startTime = cursor; cursor += event.duration; event.endTime = cursor; });
    return { events: events, errors: errors, totalDuration: cursor, sceneMode: sceneMode };
  }

  function formatTime(seconds) {
    const safe = Math.max(0, Number(seconds) || 0);
    const minutes = Math.floor(safe / 60);
    return String(minutes).padStart(2, '0') + ':' + (safe - minutes * 60).toFixed(1).padStart(4, '0');
  }

  function formatLabel(value) {
    return String(value || '').split('-').map(function (part) {
      return part.charAt(0).toUpperCase() + part.slice(1);
    }).join(' ');
  }

  function setDiagnostics(message, type) {
    const node = $('diagnostics');
    node.className = 'diagnostics ' + (type || 'info');
    node.replaceChildren();
    const icon = document.createElement('span');
    icon.className = 'diagnostic-icon';
    icon.textContent = type === 'error' ? '!' : type === 'success' ? '✓' : 'i';
    const text = document.createElement('span');
    text.textContent = message;
    node.append(icon, text);
  }

  function rememberMissingAsset(src) {
    if (state.missingAssets.indexOf(src) === -1) state.missingAssets.push(src);
  }

  function loadImage(src) {
    if (!src) return Promise.resolve(null);
    if (state.imageCache[src]) return Promise.resolve(state.imageCache[src]);
    if (state.imagePromises[src]) return state.imagePromises[src];

    let requestPromise;
    requestPromise = new Promise(function (resolve) {
      const image = new Image();
      let settled = false;
      let timeoutId = 0;

      function finish(success) {
        if (settled) return;
        settled = true;
        if (timeoutId) clearTimeout(timeoutId);
        image.onload = null;
        image.onerror = null;

        if (success && image.naturalWidth > 0 && image.naturalHeight > 0) {
          state.imageCache[src] = image;
          state.missingAssets = state.missingAssets.filter(function (item) { return item !== src; });
          resolve(image);
          return;
        }

        state.imageCache[src] = null;
        rememberMissingAsset(src);
        if (state.imagePromises[src] === requestPromise) delete state.imagePromises[src];
        resolve(null);
      }

      image.decoding = 'async';
      image.onload = function () { finish(true); };
      image.onerror = function () { finish(false); };
      timeoutId = setTimeout(function () {
        try { image.src = ''; } catch (error) {}
        finish(false);
      }, IMAGE_LOAD_TIMEOUT_MS);
      image.src = src;
    });

    state.imagePromises[src] = requestPromise;
    return requestPromise;
  }

  async function loadImagesWithLimit(paths, onProgress, concurrency) {
    const uniquePaths = Array.from(new Set((paths || []).filter(Boolean)));
    if (!uniquePaths.length) return { loaded: 0, missing: [], total: 0 };

    let cursor = 0;
    let completed = 0;
    let loaded = 0;
    const missing = [];
    const workerCount = Math.max(1, Math.min(uniquePaths.length, concurrency || IMAGE_LOAD_CONCURRENCY));

    async function worker() {
      while (true) {
        const index = cursor;
        cursor += 1;
        if (index >= uniquePaths.length) return;

        const path = uniquePaths[index];
        let image = null;
        try { image = await loadImage(path); } catch (error) { image = null; }
        if (image) loaded += 1;
        else missing.push(path);

        completed += 1;
        if (typeof onProgress === 'function') onProgress(completed, uniquePaths.length, path, Boolean(image));
      }
    }

    await Promise.all(Array.from({ length: workerCount }, worker));
    return { loaded: loaded, missing: missing, total: uniquePaths.length };
  }

  function collectEventImagePaths(events) {
    const paths = [];
    function addCharacterAssets(characterId, expression) {
      const character = state.characters.find(function (item) { return item.id === characterId; });
      if (!character) return;
      const face = character.face === false ? null : resolveExpression(character, expression || 'normal');
      const basePath = face && face.base ? face.base : character.base;
      if (basePath) paths.push(basePath);
    }
    (events || []).forEach(function (event) {
      if (event.sceneMode && Array.isArray(event.sceneActors)) {
        event.sceneActors.forEach(function (actor) {
          addCharacterAssets(actor.characterId, actor.expression);
        });
      } else {
        addCharacterAssets(event.characterId, event.expression);
      }
    });
    return Array.from(new Set(paths.filter(Boolean)));
  }

  function collectEventFaces(events) {
    const requests = [];
    const seen = Object.create(null);
    function add(characterId, expression) {
      const character = state.characters.find(function (item) { return item.id === characterId; });
      if (!character || character.face === false) return;
      const name = expression || 'normal';
      const key = character.id + '|' + name;
      if (seen[key]) return;
      seen[key] = true;
      requests.push({ character: character, expression: name });
    }
    (events || []).forEach(function (event) {
      if (event.sceneMode && Array.isArray(event.sceneActors)) {
        event.sceneActors.forEach(function (actor) { add(actor.characterId, actor.expression); });
      } else {
        add(event.characterId, event.expression);
      }
    });
    return requests;
  }

  function faceVariantKey(character, expression, mouth, facing, blink) {
    return [character.id, expression, mouth, facing, blink ? 'blink' : 'open'].join('|');
  }

  function loadFaceVariant(character, expression, face, mouth, facing, blink) {
    const key = faceVariantKey(character, expression, mouth, facing, blink);
    if (state.faceImageCache[key]) return Promise.resolve(state.faceImageCache[key]);
    if (state.faceImagePromises[key]) return state.faceImagePromises[key];
    if (!face.module || !window.SIU2DFaces || !window.SIU2DFaces.has(face.module)) {
      return Promise.reject(new Error('Módulo facial ausente para ' + character.name + ': ' + (face.module || expression)));
    }
    const svg = window.SIU2DFaces.renderSvg(face.module, {
      talking: mouth === 'talk',
      facing: facing,
      blink: Boolean(blink),
      style: character.faceStyle || {}
    });
    const image = new Image();
    const promise = new Promise(function (resolve, reject) {
      const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
      image.decoding = 'async';
      image.onload = function () {
        URL.revokeObjectURL(url);
        state.faceImageCache[key] = image;
        delete state.faceImagePromises[key];
        resolve(image);
      };
      image.onerror = function () {
        URL.revokeObjectURL(url);
        delete state.faceImagePromises[key];
        reject(new Error('Não foi possível preparar o rosto vetorial: ' + character.name + ' · ' + expression));
      };
      image.src = url;
    });
    state.faceImagePromises[key] = promise;
    return promise;
  }

  async function ensureFaceVariants(requests) {
    const tasks = [];
    (requests || []).forEach(function (request) {
      const character = request.character;
      const expression = request.expression || 'normal';
      const face = resolveExpression(character, expression);
      if (!character || character.face === false || !face) return;
      ['left', 'center', 'right', 'up', 'down', 'up-left', 'up-right', 'down-left', 'down-right'].forEach(function (facing) {
        ['talk', 'pause'].forEach(function (mouth) {
          tasks.push(loadFaceVariant(character, expression, face, mouth, facing, false));
          tasks.push(loadFaceVariant(character, expression, face, mouth, facing, true));
        });
      });
    });
    await Promise.all(tasks);
    return { loaded: tasks.length, total: tasks.length };
  }

  function updateAssetNotice(title, description, status) {
    const node = $('asset-notice');
    node.classList.toggle('assets-loaded', status === 'success');
    node.classList.toggle('assets-warning', status === 'warning');
    node.querySelector('strong').textContent = title;
    node.querySelector('p').textContent = description;
  }

  async function ensureLabAssets() {
    const character = state.characters.find(function (item) { return item.id === state.labCharacter; });
    if (!character) return;
    const expression = state.labExpression;
    const face = character.face === false ? null : resolveExpression(character, expression);
    const paths = [face && face.base ? face.base : character.base];
    await loadImagesWithLimit(paths, null, 3);
    await ensureFaceVariants([{ character: character, expression: expression }]);
    if (state.labCharacter === character.id && state.labExpression === expression) renderLab();
  }

  function getPosition(character, expression) {
    const saved = state.positions[character.id] && state.positions[character.id][expression];
    const defaults = character.calibration || { x: 0.5, y: 0.45, scale: 0.48 };
    return saved || { x: defaults.x, y: defaults.y, scale: defaults.scale, facing: 'center' };
  }

  // Multiplicador global de escala: amplia astro e rosto juntos, preservando a calibração.
  const GLOBAL_CHARACTER_SCALE = 3;

  function getCharacterSize(character) {
    const saved = state.positions[character.id] && state.positions[character.id]._baseSize;
    const calibratedSize = Math.max(0.4, Math.min(1.25, Number(saved) || 1));
    return calibratedSize * GLOBAL_CHARACTER_SCALE;
  }

  function getBasePosition(character) {
    const saved = state.positions[character.id] && state.positions[character.id]._basePosition;
    return {
      x: Math.max(0, Math.min(1, saved && Number.isFinite(Number(saved.x)) ? Number(saved.x) : 0.5)),
      y: Math.max(0, Math.min(1, saved && Number.isFinite(Number(saved.y)) ? Number(saved.y) : 0.5))
    };
  }

  function savePositions() {
    try { localStorage.setItem(STORAGE_POSITIONS, JSON.stringify(state.positions)); } catch (error) {}
  }

  function drawBackground(context, width, height, elapsed) {
    const time = Math.max(0, Number(elapsed) || 0);
    const drift = time * 0.055;
    const base = context.createLinearGradient(0, 0, width, height);
    base.addColorStop(0, '#080d25');
    base.addColorStop(0.32, '#11112f');
    base.addColorStop(0.68, '#0b1230');
    base.addColorStop(1, '#05091b');
    context.save();
    context.fillStyle = base;
    context.fillRect(0, 0, width, height);

    const nebulae = [
      { x: 0.18 + Math.sin(drift * 0.72) * 0.12, y: 0.22 + Math.cos(drift * 0.53) * 0.08, radius: 0.78, color: [50, 83, 178], alpha: 0.22 + Math.sin(drift * 0.31) * 0.055 },
      { x: 0.78 + Math.cos(drift * 0.61 + 1.4) * 0.13, y: 0.48 + Math.sin(drift * 0.47) * 0.12, radius: 0.9, color: [101, 55, 158], alpha: 0.18 + Math.sin(drift * 0.24 + 1.7) * 0.05 },
      { x: 0.42 + Math.sin(drift * 0.43 + 2.1) * 0.16, y: 0.88 + Math.cos(drift * 0.58) * 0.07, radius: 0.72, color: [39, 91, 164], alpha: 0.15 + Math.sin(drift * 0.27 + 3.2) * 0.045 }
    ];

    nebulae.forEach(function (nebula) {
      const x = nebula.x * width;
      const y = nebula.y * height;
      const radius = Math.max(width, height) * nebula.radius;
      const glow = context.createRadialGradient(x, y, 0, x, y, radius);
      const color = nebula.color;
      glow.addColorStop(0, 'rgba(' + color.join(',') + ',' + nebula.alpha + ')');
      glow.addColorStop(0.38, 'rgba(' + color.join(',') + ',' + (nebula.alpha * 0.42) + ')');
      glow.addColorStop(1, 'rgba(' + color.join(',') + ',0)');
      context.fillStyle = glow;
      context.fillRect(0, 0, width, height);
    });

    const verticalShade = context.createLinearGradient(0, 0, 0, height);
    verticalShade.addColorStop(0, 'rgba(2,5,18,0.12)');
    verticalShade.addColorStop(0.5, 'rgba(16,20,53,0.02)');
    verticalShade.addColorStop(1, 'rgba(1,4,15,0.24)');
    context.fillStyle = verticalShade;
    context.fillRect(0, 0, width, height);
    context.restore();
  }

  // Campo determinístico em mosaico: repete-se sem emendas em qualquer direção.
  // A semente fixa mantém exatamente o mesmo céu entre prévia e exportação.
  const STAR_FIELD = (function () {
    let seed = 20261216;
    function random() {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    return Array.from({ length: 560 }, function (_, index) {
      const radius = index % 32 === 0
        ? 1.35 + random() * 0.65
        : 0.38 + Math.pow(random(), 1.8) * 0.9;
      return {
        x: random(),
        y: random(),
        radius: radius,
        alpha: 0.38 + random() * 0.52,
        glow: index % 32 === 0
      };
    });
  })();

  function drawForegroundStars(context, width, height, offsetX, offsetY) {
    // O céu ocupa o quadro inteiro e se repete horizontal/verticalmente.
    // Cópias nas bordas evitam que estrelas sumam durante a passagem pelo limite.
    const shiftX = ((Number(offsetX) || 0) % width + width) % width;
    const shiftY = ((Number(offsetY) || 0) % height + height) % height;
    const scale = width / 1080;
    context.save();
    context.fillStyle = '#ffffff';
    context.shadowColor = '#dce8ff';
    context.shadowBlur = 3 * scale;

    STAR_FIELD.forEach(function (star) {
      const x = (star.x * width + shiftX) % width;
      const y = (star.y * height + shiftY) % height;
      const radius = star.radius * scale;
      const xs = [x];
      const ys = [y];
      if (x < radius + 1) xs.push(x + width);
      if (x > width - radius - 1) xs.push(x - width);
      if (y < radius + 1) ys.push(y + height);
      if (y > height - radius - 1) ys.push(y - height);

      context.globalAlpha = star.alpha;
      context.shadowBlur = star.glow ? 7 * scale : 2.5 * scale;
      xs.forEach(function (drawX) {
        ys.forEach(function (drawY) {
          context.beginPath();
          context.arc(drawX, drawY, radius, 0, Math.PI * 2);
          context.fill();
        });
      });
    });
    context.restore();
  }

  const ASTEROID_FIELD = (function () {
    let seed = 20261227;
    function random() {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    return Array.from({ length: 18 }, function (_, index) {
      const angle = random() * Math.PI * 2;
      const speedBand = index % 6 === 0 ? 34 + random() * 12
        : index % 3 === 0 ? 5 + random() * 7
          : 15 + random() * 13;
      const pointCount = 8 + Math.floor(random() * 5);
      const points = Array.from({ length: pointCount }, function () {
        return 0.72 + random() * 0.34;
      });
      const craterCount = 2 + Math.floor(random() * 3);
      const craters = Array.from({ length: craterCount }, function () {
        const angle = random() * Math.PI * 2;
        const distance = random() * 0.48;
        return {
          x: Math.cos(angle) * distance,
          y: Math.sin(angle) * distance,
          radius: 0.07 + random() * 0.09
        };
      });
      const rotationBand = index % 5 === 0 ? 0
        : index % 4 === 0 ? (random() < 0.5 ? -1 : 1) * (0.025 + random() * 0.055)
          : (random() < 0.5 ? -1 : 1) * (0.14 + random() * 0.42);
      return {
        x: random(),
        y: random(),
        radius: 8 + random() * 16,
        angle: random() * Math.PI * 2,
        vx: Math.cos(angle) * speedBand,
        vy: Math.sin(angle) * speedBand,
        rotation: random() * Math.PI * 2,
        rotationSpeed: rotationBand,
        opacity: 0.42 + random() * 0.3,
        points: points,
        craters: craters
      };
    });
  })();

  function drawAsteroidField(context, width, height, elapsed) {
    const time = Math.max(0, Number(elapsed) || 0);
    const scale = width / 1080;
    context.save();

    ASTEROID_FIELD.forEach(function (asteroid) {
      const margin = asteroid.radius * 2.6;
      const travelWidth = width + margin * 2;
      const travelHeight = height + margin * 2;
      const x = ((asteroid.x * width + asteroid.vx * time + margin) % travelWidth + travelWidth) % travelWidth - margin;
      const y = ((asteroid.y * height + asteroid.vy * time + margin) % travelHeight + travelHeight) % travelHeight - margin;
      const radius = asteroid.radius * scale;

      context.save();
      context.globalAlpha = asteroid.opacity;
      context.translate(x, y);
      context.rotate(asteroid.rotation + asteroid.rotationSpeed * time);

      const rockGradient = context.createRadialGradient(
        -radius * 0.34, -radius * 0.42, radius * 0.04,
        radius * 0.08, radius * 0.12, radius * 1.25
      );
      rockGradient.addColorStop(0, '#b8c0ce');
      rockGradient.addColorStop(0.42, '#808b9d');
      rockGradient.addColorStop(1, '#414b5d');

      context.beginPath();
      asteroid.points.forEach(function (factor, index) {
        const angle = index / asteroid.points.length * Math.PI * 2;
        const pointX = Math.cos(angle) * radius * factor;
        const pointY = Math.sin(angle) * radius * factor;
        if (index === 0) context.moveTo(pointX, pointY);
        else context.lineTo(pointX, pointY);
      });
      context.closePath();
      context.fillStyle = rockGradient;
      context.strokeStyle = 'rgba(30,38,54,0.92)';
      context.lineWidth = Math.max(1.1, 1.65 * scale);
      context.shadowColor = 'rgba(103,129,178,0.28)';
      context.shadowBlur = 5 * scale;
      context.fill();
      context.stroke();
      context.shadowBlur = 0;

      asteroid.craters.forEach(function (crater) {
        context.beginPath();
        context.ellipse(
          crater.x * radius, crater.y * radius,
          crater.radius * radius * 1.15, crater.radius * radius * 0.78,
          -0.35, 0, Math.PI * 2
        );
        context.fillStyle = 'rgba(42,51,67,0.34)';
        context.fill();
        context.strokeStyle = 'rgba(207,216,231,0.24)';
        context.lineWidth = Math.max(0.6, 0.85 * scale);
        context.stroke();
      });

      context.beginPath();
      context.moveTo(-radius * 0.48, -radius * 0.48);
      context.quadraticCurveTo(-radius * 0.08, -radius * 0.72, radius * 0.36, -radius * 0.43);
      context.strokeStyle = 'rgba(231,237,247,0.28)';
      context.lineWidth = Math.max(0.7, 1.1 * scale);
      context.stroke();
      context.restore();
    });

    context.restore();
  }

  function drawImageContain(context, image, x, y, maxWidth, maxHeight) {
    if (!image || !image.naturalWidth || !image.naturalHeight) return null;
    const ratio = Math.min(maxWidth / image.naturalWidth, maxHeight / image.naturalHeight);
    const width = image.naturalWidth * ratio;
    const height = image.naturalHeight * ratio;
    const rect = { x: x + (maxWidth - width) / 2, y: y + (maxHeight - height) / 2, width: width, height: height };
    context.drawImage(image, rect.x, rect.y, rect.width, rect.height);
    return rect;
  }

  function drawFace(context, character, expression, type, baseX, baseY, baseWidth, baseHeight, time, facing, labMode) {
    const face = resolveExpression(character, expression);
    if (!face || !face.module) return;
    const position = getPosition(character, expression);
    const talking = type === 'fala' && (Math.sin(time * Math.PI * 2 * 4.6) > -0.12);
    const direction = facing || position.facing || 'center';
    const mouth = talking ? 'talk' : 'pause';
    const phase = String(character.id || '').split('').reduce(function (sum, char) { return sum + char.charCodeAt(0); }, 0) * 0.071;
    const blinkCycle = (time + phase) % 4.7;
    const blink = blinkCycle > 4.48 && blinkCycle < 4.66;
    const image = state.faceImageCache[faceVariantKey(character, expression, mouth, direction, blink)];
    if (!image || !image.complete || !image.naturalWidth) return;
    const width = baseWidth * position.scale * CHARACTER_SIZE_REDUCTION;
    const height = width * (image.naturalHeight / image.naturalWidth);
    const centerX = baseX + position.x * baseWidth;
    const centerY = baseY + position.y * baseHeight;
    const style = character.faceStyle || {};
    const iris = style.iris || '#64748b';
    const line = style.line || '#172033';
    const skin = character.color || '#8b9bb4';
    const phase = String(character.id || '').split('').reduce(function (sum, char) {
      return sum + char.charCodeAt(0);
    }, 0) * 0.037;
    const horizontalDirection = direction.indexOf('left') >= 0 ? 1 : direction.indexOf('right') >= 0 ? -1 : 0;
    const verticalDirection = direction.indexOf('up') === 0 ? -1 : direction.indexOf('down') === 0 ? 1 : 0;
    const wanderX = Math.sin(time * 0.72 + phase) * 4.5 + Math.sin(time * 0.31 + phase * 1.9) * 2;
    const wanderY = Math.sin(time * 0.57 + phase * 1.4) * 3;
    const gazeX = horizontalDirection * 15 + wanderX;
    const gazeY = verticalDirection * 10 + wanderY;
    const cycle = 4.1 + (phase % 1.25);
    const blinkTime = (time + phase * 0.43) % cycle;
    const blink = blinkTime < 0.11 ? blinkTime / 0.11
      : blinkTime < 0.25 ? 1 - (blinkTime - 0.11) / 0.14 : 0;
    context.save();
    context.translate(centerX, centerY);
    const faceRotation = Number(character.faceRotation) || 0;
    if (faceRotation) context.rotate(faceRotation * Math.PI / 180);
    context.drawImage(image, -width / 2, -height / 2, width, height);
    const faceDefinition = window.SIU2DFaces && window.SIU2DFaces.getDefinition
      ? window.SIU2DFaces.getDefinition(face.module) : null;
    if (!faceDefinition || (faceDefinition.eyes !== 'closed' && faceDefinition.eyes !== 'sunglasses')) {
    context.save();
    context.scale(width / 512, height / 360);
    [168, 344].forEach(function (eyeX) {
      context.save();
      context.beginPath();
      context.ellipse(eyeX, 154, 34, 36, 0, 0, Math.PI * 2);
      context.fillStyle = '#fffdf9';
      context.fill();
      if (blink > 0.82) {
        context.beginPath();
        context.ellipse(eyeX, 154, 48, 8 + (1 - blink) * 48, 0, 0, Math.PI * 2);
        context.fillStyle = skin;
        context.fill();
        context.beginPath();
        context.moveTo(eyeX - 48, 154);
        context.quadraticCurveTo(eyeX, 154 + 13 * blink, eyeX + 48, 154);
        context.strokeStyle = line;
        context.lineWidth = 8;
        context.lineCap = 'round';
        context.stroke();
      } else {
        context.save();
        context.translate(eyeX + gazeX, 157 + gazeY);
        context.scale(1, Math.max(0.12, 1 - blink * 0.88));
        context.beginPath();
        context.arc(0, 0, 27, 0, Math.PI * 2);
        context.fillStyle = iris;
        context.fill();
        context.beginPath();
        context.arc(2, 0, 18, 0, Math.PI * 2);
        context.fillStyle = '#111827';
        context.fill();
        context.beginPath();
        context.arc(-7, -9, 7, 0, Math.PI * 2);
        context.fillStyle = '#ffffff';
        context.fill();
        context.restore();
      }
      context.restore();
    });
    }
    context.restore();
    context.restore();
  }

  function drawSubtitle(event) {
    if (!event || event.type !== 'fala' || !event.text) return;
    const maxWidth = W - 150;
    let fontSize = 55;
    let lines = [];
    while (fontSize >= 30) {
      ctx.font = '700 ' + fontSize + 'px system-ui, sans-serif';
      lines = [];
      let line = '';
      String(event.text).trim().split(/\s+/).forEach(function (word) {
        const candidate = line ? line + ' ' + word : word;
        if (ctx.measureText(candidate).width <= maxWidth) line = candidate;
        else { if (line) lines.push(line); line = word; }
      });
      if (line) lines.push(line);
      if (lines.length * fontSize * 1.2 <= 320) break;
      fontSize -= 2;
    }
    const lineHeight = Math.round(fontSize * 1.22);
    const boxHeight = lines.length * lineHeight + 54;
    const boxY = H - boxHeight - 100;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,.76)';
    ctx.fillRect(38, boxY, W - 76, boxHeight);
    ctx.font = '700 ' + fontSize + 'px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff';
    ctx.shadowColor = '#000'; ctx.shadowBlur = 8;
    lines.forEach(function (line, i) { ctx.fillText(line, W / 2, boxY + 27 + lineHeight * (i + 0.5), maxWidth); });
    ctx.restore();
  }

  function drawCharacterLayer(event, elapsed, alpha, offsetX, scenePose) {
    const character = state.characters.find(function (c) { return c.id === event.characterId; });
    if (!character) return;

    const face = character.face === false ? null : resolveExpression(character, event.expression);
    const basePath = face && face.base ? face.base : character.base;
    const base = state.imageCache[basePath];
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    const horizontalOffset = Number(offsetX) || 0;
    ctx.translate(horizontalOffset, 0);

    const displayScale = Number(character.displayScale) > 0 ? Number(character.displayScale) : 1;
    const poseScale = scenePose && Number(scenePose.scale) > 0 ? Number(scenePose.scale) : 1;
    const maxBaseSize = 850 * getCharacterSize(character) * displayScale * poseScale * CHARACTER_SIZE_REDUCTION;
    const basePosition = scenePose
      ? { x: Math.max(0, Math.min(1, Number(scenePose.x))), y: Math.max(0, Math.min(1, Number(scenePose.y))) }
      : getBasePosition(character);
    // Flutuação orbital lenta: dois movimentos sobrepostos criam deslocamento
    // orgânico em X/Y sem depender do estado de fala ou pausa.
    const phase = String(character.id || '').split('').reduce(function (sum, char) {
      return sum + char.charCodeAt(0);
    }, 0) * 0.037;
    // Flutuação espacial mais evidente, mas ainda lenta e contínua:
    // ondas independentes em X e Y evitam um movimento mecânico em linha reta.
    const driftX = character.disableBob ? 0
      : Math.sin(elapsed * 2.05 + phase) * 42 + Math.sin(elapsed * 1.02 + phase * 1.7) * 14;
    const driftY = character.disableBob ? 0
      : Math.sin(elapsed * 2.35 + phase * 1.3) * 36 + Math.sin(elapsed * 1.175 + phase * 0.7) * 12;
    const driftRotation = character.disableBob ? 0 : Math.sin(elapsed * 1.35 + phase) * 0.48;
    const rotationSpeed = Number(character.rotationSpeed) || 0;
    if (rotationSpeed || driftRotation) {
      const rotationCenterX = W * basePosition.x + driftX;
      const rotationCenterY = H * basePosition.y + driftY;
      ctx.translate(rotationCenterX, rotationCenterY);
      ctx.rotate((elapsed * rotationSpeed + driftRotation) * Math.PI / 180);
      ctx.translate(-rotationCenterX, -rotationCenterY);
    }

    // Squash & Stretch: corpo e expressão são deformados juntos durante a fala.
    // O pulso comprime levemente na vertical e expande na horizontal, retornando
    // suavemente ao formato original entre os pulsos.
    const speechPulse = event.type === 'fala'
      ? Math.max(0, Math.sin(elapsed * Math.PI * 2 * 3.2))
      : 0;
    const squashX = 1 + speechPulse * 0.045;
    const squashY = 1 - speechPulse * 0.065;
    const transformCenterX = W * basePosition.x + driftX;
    const transformCenterY = H * basePosition.y + driftY;

    ctx.translate(transformCenterX, transformCenterY);
    ctx.scale(squashX, squashY);
    ctx.translate(-transformCenterX, -transformCenterY);

    const baseX = W * basePosition.x + driftX - maxBaseSize / 2;
    const baseY = transformCenterY - maxBaseSize / 2;
    let baseRect = null;

    if (base && base.complete && base.naturalWidth) {
      baseRect = drawImageContain(ctx, base, baseX, baseY, maxBaseSize, maxBaseSize);
    } else {
      ctx.fillStyle = character.color;
      ctx.beginPath();
      ctx.arc(W * basePosition.x, baseY + maxBaseSize / 2, 280, 0, Math.PI * 2);
      ctx.fill();
      baseRect = { x: baseX, y: baseY, width: maxBaseSize, height: maxBaseSize };
    }

    if (baseRect && character.face !== false) {
      drawFace(ctx, character, event.expression, event.type, baseRect.x, baseRect.y,
        baseRect.width, baseRect.height, elapsed, event.facing, false);
    }
    ctx.restore();
  }

  function drawEventOverlay(event) {
    const character = state.characters.find(function (c) { return c.id === event.characterId; });
    if (!character) return;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,.62)';
    ctx.fillRect(0, 0, W, 126);
    ctx.font = '800 58px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    ctx.shadowColor = '#000';
    ctx.shadowBlur = 10;
    ctx.fillText(character.name.toUpperCase(), W / 2, 63, W - 90);
    ctx.restore();
    drawSubtitle(event);
  }

  function drawEventScene(event, elapsed, alpha, offsetX) {
    drawCharacterLayer(event, elapsed, alpha, offsetX || 0);
    drawEventOverlay(event);
  }

  function getStarTransitionMotion(event, elapsed, shouldAnimate) {
    if (!event) return { x: 0, y: 0 };
    let offsetX = 0;
    let offsetY = 0;
    const lastIndex = Math.min(event.id, state.events.length - 1);

    for (let index = 0; index <= lastIndex; index += 1) {
      const transitionEvent = state.events[index];
      if (!transitionEvent || !transitionEvent.transition || transitionEvent.previousEventId === null) continue;
      const previous = state.events[transitionEvent.previousEventId];
      let sign = transitionEvent.transitionDirection === 'left' ? -1 : 1;
      if (transitionEvent.transition === 'suave' && previous) {
        const fromIndex = CHARACTER_ORDER.indexOf(previous.characterId);
        const toIndex = CHARACTER_ORDER.indexOf(transitionEvent.characterId);
        sign = toIndex < fromIndex ? -1 : 1;
      }

      const isCurrent = index === event.id;
      let progress = isCurrent && shouldAnimate ? 0 : 1;
      if (isCurrent && shouldAnimate) {
        const duration = Math.min(
          transitionEvent.transition === 'rolling' ? ROLLING_TRANSITION_DURATION
            : transitionEvent.transition === 'replacement' ? REPLACEMENT_TRANSITION_DURATION
              : CHARACTER_TRANSITION_DURATION,
          transitionEvent.duration
        );
        progress = Math.max(0, Math.min(1, (elapsed - transitionEvent.startTime) / duration));
      }
      // Deslocamento acumulado e em parallax: o campo estelar atravessa a cena
      // junto com as trocas, mas em uma camada mais distante e com percurso menor.
      offsetX += sign * 150 * progress;
      offsetY += sign * 18 * progress;
    }
    return { x: offsetX, y: offsetY };
  }

  function drawSceneFrame(event, elapsed) {
    if (event.type === 'narrative') return;
    const eventElapsed = Math.max(0, elapsed - event.startTime);
    let cameraScale = Number(event.cameraScale) > 0 ? Number(event.cameraScale) : 1;
    let cameraFocus = event.cameraFocus || { x: W / 2, y: H / 2 };

    if (event.sceneEffect && event.sceneEffect.type === 'zoom') {
      const progress = Math.max(0, Math.min(1, eventElapsed / Math.max(0.001, event.duration)));
      const eased = progress * progress * (3 - 2 * progress);
      cameraScale = event.sceneEffect.fromScale +
        (event.sceneEffect.toScale - event.sceneEffect.fromScale) * eased;
      cameraFocus = event.sceneEffect.focus || cameraFocus;
    }

    ctx.save();
    ctx.translate(cameraFocus.x, cameraFocus.y);
    ctx.scale(cameraScale, cameraScale);
    ctx.translate(-cameraFocus.x, -cameraFocus.y);

    (event.sceneActors || []).forEach(function (actor) {
      const character = state.characters.find(function (item) { return item.id === actor.characterId; });
      if (!character) return;
      const isSpeaker = event.type === 'fala' && event.characterId === actor.characterId;
      const actorEvent = {
        characterId: actor.characterId,
        characterName: character.name,
        type: isSpeaker ? 'fala' : 'pausa',
        expression: actor.expression,
        facing: isSpeaker ? event.facing : actor.facing,
        text: ''
      };
      let offsetX = 0;
      if (event.sceneEffect && event.sceneEffect.characterId === actor.characterId &&
          (event.sceneEffect.type === 'hide' || event.sceneEffect.type === 'enter')) {
        const progress = Math.max(0, Math.min(1, eventElapsed / Math.max(0.001, event.duration)));
        const eased = progress * progress * (3 - 2 * progress);
        const displayScale = Number(character.displayScale) > 0 ? Number(character.displayScale) : 1;
        const travel = W + 850 * getCharacterSize(character) * displayScale * actor.scale;
        const direction = event.sceneEffect.direction === 'left' ? -1 : 1;
        offsetX = event.sceneEffect.type === 'hide'
          ? direction * travel * eased
          : direction * travel * (1 - eased);
      }
      drawCharacterLayer(actorEvent, elapsed, 1, offsetX, actor);
    });

    ctx.restore();
    if (event.type === 'fala' || event.type === 'pausa') drawEventOverlay(event);
  }

  function drawFrame(event, elapsed) {
    drawBackground(ctx, W, H, elapsed);
    const shouldAnimate = state.playing || state.exporting || state.seeking;
    const starMotion = getStarTransitionMotion(event, elapsed, shouldAnimate);
    if (!event) {
      drawAsteroidField(ctx, W, H, elapsed);
      drawForegroundStars(ctx, W, H, starMotion.x, starMotion.y);
      return;
    }

    if (event.asteroidsEnabled !== false) drawAsteroidField(ctx, W, H, elapsed);
    if (event.starsEnabled) drawForegroundStars(ctx, W, H, starMotion.x, starMotion.y);
    if (event.sceneMode) {
      drawSceneFrame(event, elapsed);
      return;
    }
    const eventElapsed = Math.max(0, elapsed - event.startTime);
    if (event.type === 'narrative') {
      const previousEvent = event.previousEventId === null ? null : state.events[event.previousEventId];
      if (shouldAnimate && event.transition === 'suave' && previousEvent && previousEvent.type !== 'narrative') {
        const transitionDuration = Math.min(CHARACTER_TRANSITION_DURATION, event.duration);
        const progress = Math.max(0, Math.min(1, eventElapsed / transitionDuration));
        const outgoingEvent = Object.assign({}, previousEvent, { type: 'pausa', text: '', facing: 'center' });
        drawCharacterLayer(outgoingEvent, elapsed, 1 - progress, 0);
      }
      return;
    }
    const previousEvent = event.previousEventId === null
      ? null
      : state.events[event.previousEventId];

    if (shouldAnimate && event.transition === 'suave' && previousEvent) {
      const transitionDuration = Math.min(CHARACTER_TRANSITION_DURATION, event.duration);
      const progress = Math.max(0, Math.min(1, eventElapsed / transitionDuration));
      const outgoingEvent = Object.assign({}, previousEvent, { type: 'pausa', text: '', facing: 'center' });

      // Suave preserva o crossfade clássico entre os dois personagens.
      drawCharacterLayer(outgoingEvent, elapsed, 1 - progress, 0);
      drawCharacterLayer(event, elapsed, progress, 0);
      drawEventOverlay(event);
    } else if (shouldAnimate && (event.transition === 'replacement' || event.transition === 'rolling') && previousEvent) {
      const transitionDuration = Math.min(
        event.transition === 'rolling' ? ROLLING_TRANSITION_DURATION : REPLACEMENT_TRANSITION_DURATION,
        event.duration
      );
      const rawProgress = Math.max(0, Math.min(1, eventElapsed / transitionDuration));
      // Replacement recupera a curva original; Rolling mantém a chegada rápida do sistema automático.
      const progress = event.transition === 'rolling'
        ? 1 - Math.pow(1 - rawProgress, 3)
        : rawProgress * rawProgress * (3 - 2 * rawProgress);
      const outgoingEvent = Object.assign({}, previousEvent, { type: 'pausa', text: '', facing: 'center' });
      const previousCharacter = state.characters.find(function (c) { return c.id === previousEvent.characterId; });
      const nextCharacter = state.characters.find(function (c) { return c.id === event.characterId; });
      const previousTravel = W + 850 * (previousCharacter ? getCharacterSize(previousCharacter) * (Number(previousCharacter.displayScale) > 0 ? Number(previousCharacter.displayScale) : 1) : 1);
      const nextTravel = W + 850 * (nextCharacter ? getCharacterSize(nextCharacter) * (Number(nextCharacter.displayScale) > 0 ? Number(nextCharacter.displayScale) : 1) : 1);
      const sign = event.transitionDirection === 'left' ? -1 : 1;

      // Replacement: o anterior sai completamente; o próximo vem do lado oposto e para no centro.
      const transitionPair = [
        { event: outgoingEvent, offset: sign * previousTravel * progress },
        { event: event, offset: -sign * nextTravel * (1 - progress) }
      ].slice(0, MAX_TRANSITION_CHARACTERS);
      transitionPair.forEach(function (item) {
        drawCharacterLayer(item.event, elapsed, 1, item.offset);
      });
      drawEventOverlay(event);
    } else {
      // Sem transição: eventos do mesmo personagem entram imediatamente.
      drawEventScene(event, elapsed, 1, 0);
    }

  }

  function renderLab() {
    if (!state.manifest) return;
    const character = state.characters.find(function (c) { return c.id === state.labCharacter; }) || state.characters[0];
    const expression = state.labExpression;
    const face = character.face === false ? null : resolveExpression(character, expression);
    const basePath = face && face.base ? face.base : character.base;
    const base = state.imageCache[basePath];
    const displayScale = Number(character.displayScale) > 0 ? Number(character.displayScale) : 1;
    const boxSize = 560 * (getCharacterSize(character) / GLOBAL_CHARACTER_SCALE) * displayScale;
    const basePosition = getBasePosition(character);
    const x = labCanvas.width * basePosition.x - boxSize / 2;
    const y = labCanvas.height * basePosition.y - boxSize / 2;
    drawBackground(labCtx, labCanvas.width, labCanvas.height);
    const baseRect = base && base.complete && base.naturalWidth
      ? drawImageContain(labCtx, base, x, y, boxSize, boxSize)
      : null;
    if (baseRect) {
      drawFace(labCtx, character, expression, $('lab-mouth').value, baseRect.x, baseRect.y, baseRect.width, baseRect.height, 0, $('lab-facing').value, true);
      labCtx.save();
      labCtx.strokeStyle = 'rgba(170,160,255,.55)'; labCtx.lineWidth = 2;
      labCtx.strokeRect(baseRect.x, baseRect.y, baseRect.width, baseRect.height);
      labCtx.beginPath();
      labCtx.moveTo(baseRect.x + baseRect.width / 2, baseRect.y);
      labCtx.lineTo(baseRect.x + baseRect.width / 2, baseRect.y + baseRect.height);
      labCtx.moveTo(baseRect.x, baseRect.y + baseRect.height / 2);
      labCtx.lineTo(baseRect.x + baseRect.width, baseRect.y + baseRect.height / 2);
      labCtx.stroke();
      labCtx.restore();
    }
  }

  function getLabPosition() {
    const character = state.characters.find(function (c) { return c.id === state.labCharacter; });
    return getPosition(character, state.labExpression);
  }

  function updateLabControls() {
    const p = getLabPosition();
    $('lab-x').value = Math.round(p.x * 100);
    $('lab-y').value = Math.round(p.y * 100);
    $('lab-scale').value = Math.round(p.scale * 100);
    const character = state.characters.find(function (c) { return c.id === state.labCharacter; });
    $('lab-base-size').value = Math.round(getCharacterSize(character) * 100);
    const basePosition = getBasePosition(character);
    $('lab-base-x').value = Math.round(basePosition.x * 100);
    $('lab-base-y').value = Math.round(basePosition.y * 100);
    $('lab-base-x-value').textContent = $('lab-base-x').value + '%';
    $('lab-base-y-value').textContent = $('lab-base-y').value + '%';
    $('lab-base-size-value').textContent = $('lab-base-size').value + '%';
    $('lab-x-value').textContent = $('lab-x').value + '%';
    $('lab-y-value').textContent = $('lab-y').value + '%';
    $('lab-scale-value').textContent = $('lab-scale').value + '%';
    $('lab-facing').value = p.facing || 'center';
  }

  function populateLabExpressions() {
    const character = state.characters.find(function (c) { return c.id === state.labCharacter; });
    const select = $('lab-expression');
    select.replaceChildren();
    Object.keys(character.expressions || {}).forEach(function (key) {
      const option = document.createElement('option');
      option.value = key; option.textContent = formatLabel(key);
      select.append(option);
    });
    if (!character.expressions[state.labExpression]) state.labExpression = Object.keys(character.expressions || {})[0];
    select.value = state.labExpression;
    updateLabControls();
    renderLab();
  }

  function renderCharacterLibrary() {
    const grid = $('character-grid');
    grid.replaceChildren();
    $('library-count').textContent = state.characters.length + ' personagens';
    state.characters.forEach(function (character) {
      const card = document.createElement('article'); card.className = 'character-card';
      const thumb = document.createElement('div'); thumb.className = 'character-thumb';
      const image = document.createElement('img');
      image.src = character.base;
      image.alt = 'Base de ' + character.name;
      image.loading = 'lazy';
      image.decoding = 'async';
      image.addEventListener('error', function () {
        image.classList.add('asset-missing');
        image.alt = 'Imagem indisponível: ' + character.name;
      }, { once: true });
      thumb.append(image);
      const heading = document.createElement('div'); heading.className = 'character-card-heading';
      const dot = document.createElement('span'); dot.className = 'planet-dot'; dot.style.background = character.color;
      const name = document.createElement('strong'); name.textContent = character.name;
      heading.append(dot, name);
      const tags = document.createElement('div'); tags.className = 'expression-tags';
      Object.keys(character.expressions || {}).forEach(function (expression) {
        const tag = document.createElement('span'); tag.className = 'expression-tag'; tag.textContent = formatLabel(expression); tags.append(tag);
      });
      card.append(thumb, heading, tags); grid.append(card);
    });
  }

  function renderTimeline() {
    const list = $('timeline-list'); list.replaceChildren();
    $('timeline-empty').hidden = state.events.length > 0;
    $('timeline-total').textContent = state.events.length + ' eventos';
    state.events.forEach(function (event, index) {
      const item = document.createElement('article');
      item.className = 'timeline-item'; item.dataset.eventId = String(event.id);
      const marker = document.createElement('span'); marker.className = 'timeline-marker ' + event.type; marker.textContent = String(index + 1).padStart(2, '0');
      const content = document.createElement('div'); content.className = 'timeline-content';
      const top = document.createElement('div'); top.className = 'timeline-content-top';
      const title = document.createElement('strong');
      const titleText = event.type === 'narrative' ? 'Narrative · Cena vazia'
        : event.type === 'scene_hide' ? event.characterName + ' · Saída da cena'
          : event.type === 'scene_zoom' ? event.characterName + ' · Zoom de câmera'
            : event.characterName + ' · ' + (event.type === 'fala' ? 'Fala' : 'Pausa');
      title.textContent = titleText;
      const timing = document.createElement('span'); timing.textContent = event.duration.toFixed(2).replace('.', ',') + ' s';
      top.append(title, timing);
      const detail = document.createElement('p');
      detail.textContent = event.type === 'narrative' ? 'Fundo estrelado · sem personagens'
        : event.type === 'scene_hide' ? 'Saída pela ' + (event.sceneEffect.direction === 'left' ? 'esquerda' : 'direita') + ' · demais personagens permanecem'
          : event.type === 'scene_zoom' ? 'Aproximação ou afastamento da câmera'
            : event.type === 'fala' ? event.text : 'Silêncio · ' + formatLabel(event.expression);
      const directionLabel = event.facing === 'left' ? 'Esquerdo' : event.facing === 'right' ? 'Direito' : 'Nulo';
      const meta = document.createElement('small');
      meta.textContent = (event.type === 'narrative' ? 'Sem personagem'
        : event.type === 'scene_hide' || event.type === 'scene_zoom' ? 'Composição de cena'
          : formatLabel(event.expression) + ' · olhar: ' + directionLabel) + ' · ' + formatTime(event.startTime) + ' → ' + formatTime(event.endTime);
      content.append(top, detail, meta);
      const bar = document.createElement('div'); bar.className = 'timeline-bar';
      const fill = document.createElement('span'); fill.className = event.type;
      fill.style.width = Math.max(2, event.duration / Math.max(0.01, state.totalDuration) * 100) + '%'; bar.append(fill);
      item.append(marker, content, bar); list.append(item);
    });
  }

  function setActiveEvent(event) {
    state.currentEvent = event;
    state.activeEventId = event ? event.id : null;
    if (!event) { $('current-speaker').textContent = 'AGUARDANDO ROTEIRO'; return; }
    $('current-speaker').textContent = event.type === 'narrative' ? 'NARRATIVE · CENA VAZIA'
      : event.type === 'scene_hide' ? 'CENA · PERSONAGEM SAINDO'
        : event.type === 'scene_zoom' ? 'CENA · MOVIMENTO DE CÂMERA'
          : event.characterName.toUpperCase() + ' · ' + formatLabel(event.expression).toUpperCase() + ' · ' + event.type.toUpperCase();
    document.querySelectorAll('.timeline-item').forEach(function (node) {
      node.classList.toggle('active', Number(node.dataset.eventId) === event.id);
    });
  }

  function updateStats() {
    $('duration-stat').textContent = formatTime(state.totalDuration);
    $('commands-stat').textContent = String(state.events.length);
    $('current-time').textContent = '00:00.0 / ' + formatTime(state.totalDuration);
    $('timeline-scrub-time').textContent = '00:00.0 / ' + formatTime(state.totalDuration);
  }

  async function analyzeScript() {
    const token = ++state.analysisToken;
    stopPlayback(false);
    $('analyze-button').disabled = false;
    $('analyze-button').textContent = 'Analisar roteiro';

    const result = parseScript($('script-input').value);
    if (result.errors.length) {
      setDiagnostics(result.errors[0] + (result.errors.length > 1 ? ' (+' + (result.errors.length - 1) + ' erro(s))' : ''), 'error');
      $('play-button').disabled = !state.events.length;
      $('stop-button').disabled = true;
      $('export-button').disabled = !state.events.length;
      return false;
    }
    if (!result.events.length) {
      setDiagnostics('Nenhum comando de animação encontrado. A última prévia válida foi preservada.', 'error');
      $('play-button').disabled = !state.events.length;
      $('export-button').disabled = !state.events.length;
      $('stop-button').disabled = true;
      return false;
    }

    const paths = collectEventImagePaths(result.events);
    const faceRequests = collectEventFaces(result.events);
    $('analyze-button').disabled = true;
    $('analyze-button').textContent = 'Preparando rostos...';
    $('play-button').disabled = true;
    $('stop-button').disabled = true;
    $('export-button').disabled = true;
    updateAssetNotice('Preparando bases e rostos vetoriais', 'Carregando as bases tradicionais e gerando os rostos SVG a partir dos módulos JavaScript.', 'loading');
    setDiagnostics('Sintaxe válida. Preparando ' + paths.length + ' base(s) e ' + faceRequests.length + ' expressão(ões) vetorial(is)...', 'info');

    try {
      const summary = await loadImagesWithLimit(paths, function (done, total, path, success) {
        if (token !== state.analysisToken) return;
        $('analyze-button').textContent = 'Bases ' + done + '/' + total;
        setDiagnostics('Carregando bases do roteiro: ' + done + '/' + total + (success ? ' · base pronta.' : ' · base indisponível; tentando continuar.'), 'info');
      }, IMAGE_LOAD_CONCURRENCY);
      const faceSummary = await ensureFaceVariants(faceRequests);

      if (token !== state.analysisToken) return false;

      state.events = result.events;
      state.totalDuration = result.totalDuration;
      state.playhead = 0;
      const scrubber = $('timeline-scrubber');
      scrubber.min = '0';
      scrubber.max = String(state.totalDuration);
      scrubber.step = '0.01';
      scrubber.value = '0';
      scrubber.disabled = false;
      renderTimeline();
      updateStats();
      $('stage-placeholder').classList.add('hidden');
      setActiveEvent(state.events[0]);
      drawFrame(state.events[0], 0);
      $('play-button').disabled = false;
      $('export-button').disabled = false;

      if (summary.missing.length) {
        const names = summary.missing.slice(0, 2).map(function (path) { return path.split('/').pop(); }).join(', ');
        const suffix = summary.missing.length > 2 ? ' e mais ' + (summary.missing.length - 2) : '';
        updateAssetNotice('Bases parcialmente disponíveis', summary.loaded + '/' + summary.total + ' carregadas · ' + summary.missing.length + ' indisponível(is).', 'warning');
        setDiagnostics('Roteiro válido e pronto. ' + summary.missing.length + ' base(s) não carregaram (' + names + suffix + '). As expressões vetoriais foram preparadas normalmente.', 'info');
      } else {
        updateAssetNotice('Bases e rostos vetoriais prontos', summary.loaded + ' base(s) e ' + faceSummary.loaded + ' variante(s) facial(is) preparadas.', 'success');
        setDiagnostics(state.events.length + ' evento(s) preparado(s). As bases e os rostos vetoriais estão prontos para prévia e exportação.', 'success');
      }
      return true;
    } catch (error) {
      if (token === state.analysisToken) {
        updateAssetNotice('Falha ao preparar bases ou rostos', 'A análise não ficou presa. Verifique os módulos JavaScript e tente novamente.', 'warning');
        setDiagnostics('Não foi possível preparar as bases e os rostos vetoriais: ' + (error && error.message ? error.message : 'erro desconhecido') + '.', 'error');
        $('play-button').disabled = !state.events.length;
        $('export-button').disabled = !state.events.length;
      }
      return false;
    } finally {
      if (token === state.analysisToken) {
        $('analyze-button').disabled = false;
        $('analyze-button').textContent = 'Analisar roteiro';
      }
    }
  }

  function findEventAt(time) {
    let low = 0, high = state.events.length - 1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      const event = state.events[mid];
      if (time < event.startTime) high = mid - 1;
      else if (time >= event.endTime) low = mid + 1;
      else return event;
    }
    return state.events[state.events.length - 1] || null;
  }

  function renderPlaybackAt(elapsed) {
    const safe = Math.min(Math.max(0, elapsed), state.totalDuration);
    const event = findEventAt(safe);
    if (event && event.id !== state.activeEventId) setActiveEvent(event);
    drawFrame(event, safe);
    state.playhead = safe;
    $('current-time').textContent = formatTime(safe) + ' / ' + formatTime(state.totalDuration);
    $('timeline-scrub-time').textContent = formatTime(safe) + ' / ' + formatTime(state.totalDuration);
    const scrubber = $('timeline-scrubber');
    if (scrubber && !state.seeking) scrubber.value = String(safe);
    if (state.exporting) {
      const pct = Math.floor(Math.min(100, safe / Math.max(.01, state.totalDuration) * 100));
      $('export-progress-bar').style.width = pct + '%';
      $('export-progress-percent').textContent = pct + '%';
      $('export-progress-label').textContent = 'Renderizando ' + formatTime(safe) + ' / ' + formatTime(state.totalDuration);
    }
    if (safe >= state.totalDuration) {
      drawFrame(state.events[state.events.length - 1], state.totalDuration);
      $('current-time').textContent = formatTime(state.totalDuration) + ' / ' + formatTime(state.totalDuration);
      finishPlayback();
    }
  }

  function playbackLoop(timestamp) {
    if (!state.playing) return;
    renderPlaybackAt((timestamp - state.startTime) / 1000);
    if (state.playing) state.rafId = requestAnimationFrame(playbackLoop);
  }

  function finishPlayback() {
    if (!state.playing) return;
    state.playing = false;
    if (state.rafId) cancelAnimationFrame(state.rafId);
    state.rafId = 0;
    $('play-button').disabled = false; $('stop-button').disabled = true;
    if (state.exporting && state.recorder && state.recorder.state !== 'inactive') {
      // Mantém o último quadro por um curto período para o MediaRecorder registrar
      // os frames finais e fechar corretamente a linha do tempo do WebM.
      const recorder = state.recorder;
      if (state.exportStopTimer) clearTimeout(state.exportStopTimer);
      state.exportStopTimer = setTimeout(function () {
        state.exportStopTimer = 0;
        if (state.recorder !== recorder || recorder.state === 'inactive') return;
        try { recorder.requestData(); } catch (error) {}
        recorder.stop();
      }, EXPORT_FINAL_FRAME_HOLD_MS);
    }
  }

  function playFromStart() {
    if (!state.events.length || state.playing) return;
    if (state.playhead >= state.totalDuration) state.playhead = 0;
    state.playing = true;
    state.startTime = performance.now() - state.playhead * 1000;
    state.activeEventId = null;
    $('stage-placeholder').classList.add('hidden');
    $('play-button').disabled = true; $('stop-button').disabled = false;
    state.rafId = requestAnimationFrame(playbackLoop);
  }

  function stopPlayback(cancelExport) {
    if (state.playing) {
      state.playing = false;
      if (state.rafId) cancelAnimationFrame(state.rafId);
      state.rafId = 0;
      $('play-button').disabled = !state.events.length;
      $('stop-button').disabled = true;
    }
    if (cancelExport !== false && state.exporting && state.recorder && state.recorder.state !== 'inactive') {
      state.exportCancelled = true;
      if (state.exportStopTimer) clearTimeout(state.exportStopTimer);
      state.exportStopTimer = 0;
      state.recorder.stop();
    }
  }

  async function convertWebMToMP4(blob) {
    if (!state.mediabunnyPromise) {
      state.mediabunnyPromise = import('https://esm.sh/mediabunny@1.66.7').catch(function (error) {
        state.mediabunnyPromise = null;
        throw new Error('Não foi possível carregar o conversor MP4: ' + error.message);
      });
    }
    const media = await state.mediabunnyPromise;
    const input = new media.Input({ source: new media.BlobSource(blob), formats: media.ALL_FORMATS });
    const sourceDuration = await input.computeDuration();
    const expectedDuration = state.totalDuration;
    const target = new media.BufferTarget();
    const output = new media.Output({ format: new media.Mp4OutputFormat({ fastStart: 'in-memory' }), target: target });
    const conversion = await media.Conversion.init({
      input: input, output: output,
      video: { codec: 'avc', quality: new media.Quality({ bitrate: 8000000 }) },
      audio: { discard: true }
    });
    if (!conversion.isValid) throw new Error('O navegador não conseguiu preparar a conversão H.264.');
    conversion.onProgress = function (progress) {
      const pct = Math.floor(Math.max(0, Math.min(1, progress)) * 100);
      $('export-progress-bar').style.width = pct + '%';
      $('export-progress-percent').textContent = pct + '%';
      $('export-progress-label').textContent = 'Finalizando MP4...';
    };
    await conversion.execute();
    if (!target.buffer || !target.buffer.byteLength) throw new Error('O conversor não produziu dados.');
    const mp4 = new Blob([target.buffer], { type: 'video/mp4' });
    const verify = new media.Input({ source: new media.BlobSource(mp4), formats: media.ALL_FORMATS });
    const duration = await verify.computeDuration();
    const tolerance = Math.max(0.35, expectedDuration * .005);
    if (!Number.isFinite(sourceDuration) || sourceDuration < expectedDuration - tolerance) {
      throw new Error(
        'A gravação WebM já chegou incompleta: ' + Number(sourceDuration).toFixed(2) +
        ' s gravados para ' + expectedDuration.toFixed(2) +
        ' s esperados. O problema ocorreu antes da conversão MP4.'
      );
    }
    if (!Number.isFinite(duration) || duration < sourceDuration - Math.max(0.75, sourceDuration * .005)) {
      throw new Error(
        'A conversão reduziu a duração: WebM ' + Number(sourceDuration).toFixed(2) +
        ' s; MP4 ' + Number(duration).toFixed(2) + ' s. O problema ocorreu na conversão.'
      );
    }
    if (duration < expectedDuration - tolerance) {
      throw new Error(
        'Duração abaixo do roteiro: esperado ' + expectedDuration.toFixed(2) +
        ' s; WebM ' + Number(sourceDuration).toFixed(2) +
        ' s; MP4 ' + Number(duration).toFixed(2) + ' s.'
      );
    }
    return { blob: mp4, duration: duration };
  }

  function exportAnimation() {
    if (!state.events.length || state.exporting) return;
    if (!canvas.captureStream || typeof MediaRecorder === 'undefined') {
      setDiagnostics('Este navegador não oferece captura de Canvas/MediaRecorder. Atualize o Chrome ou Edge.', 'error'); return;
    }
    const mimeTypes = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    const mimeType = mimeTypes.find(function (type) { return MediaRecorder.isTypeSupported(type); });
    if (!mimeType) { setDiagnostics('Não há um formato WebM compatível neste navegador.', 'error'); return; }

    let stream;
    try {
      stream = canvas.captureStream(FPS);
      state.exportStream = stream;
      state.recorderChunks = [];
      state.recorder = new MediaRecorder(stream, { mimeType: mimeType, videoBitsPerSecond: 8000000 });
    } catch (error) {
      if (stream) stream.getTracks().forEach(function (track) { track.stop(); });
      setDiagnostics('Não foi possível iniciar a captura: ' + error.message, 'error'); return;
    }

    state.exporting = true; state.exportCancelled = false;
    $('export-button').disabled = true; $('play-button').disabled = true;
    $('export-progress').hidden = false;
    $('export-progress-label').textContent = 'Renderizando Canvas...';
    $('export-progress-percent').textContent = '0%'; $('export-progress-bar').style.width = '0%';
    state.recorder.ondataavailable = function (event) {
      if (event.data && event.data.size) state.recorderChunks.push(event.data);
    };
    state.recorder.onerror = function () { setDiagnostics('Falha durante a captura temporária.', 'error'); };
    state.recorder.onstop = async function () {
      const cancelled = state.exportCancelled;
      const recording = new Blob(state.recorderChunks, { type: mimeType });
      if (state.exportStream) state.exportStream.getTracks().forEach(function (track) { track.stop(); });
      state.exportStream = null; state.recorderChunks = [];
      if (state.exportStopTimer) clearTimeout(state.exportStopTimer);
      state.exportStopTimer = 0;
      if (cancelled) {
        state.exporting = false; $('export-button').disabled = false; $('export-progress').hidden = true;
        setDiagnostics('Exportação interrompida. Nenhum arquivo parcial foi baixado.', 'info'); return;
      }
      try {
        if (!recording.size) throw new Error('A gravação temporária ficou vazia.');
        setDiagnostics('Renderização concluída. Convertendo e verificando o MP4...', 'info');
        $('export-progress-label').textContent = 'Convertendo para MP4 H.264...';
        const result = await convertWebMToMP4(recording);
        const url = URL.createObjectURL(result.blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'FGP-SIU2D-' + new Date().toISOString().replace(/[:.]/g, '-') + '.mp4';
        document.body.append(link); link.click(); link.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
        setDiagnostics('MP4 concluído e validado: ' + formatTime(result.duration) + '.', 'success');
      } catch (error) {
        setDiagnostics('Falha ao finalizar MP4: ' + error.message, 'error');
      } finally {
        state.exporting = false; state.recorder = null;
        $('export-button').disabled = false; $('play-button').disabled = !state.events.length;
        $('export-progress').hidden = true;
      }
    };
    state.recorder.start(250);
    playFromStart();
  }

  function setLabCharacter(id) {
    state.labCharacter = id;
    const character = state.characters.find(function (c) { return c.id === id; });
    state.labExpression = Object.keys(character.expressions || {})[0] || 'normal';
    populateLabExpressions();
    ensureLabAssets();
  }

  function updateLabFromSliders() {
    const character = state.characters.find(function (c) { return c.id === state.labCharacter; });
    if (!state.positions[character.id]) state.positions[character.id] = Object.create(null);
    state.positions[character.id]._baseSize = Number($('lab-base-size').value) / 100;
    state.positions[character.id]._basePosition = {
      x: Number($('lab-base-x').value) / 100,
      y: Number($('lab-base-y').value) / 100
    };
    state.positions[character.id][state.labExpression] = {
      x: Number($('lab-x').value) / 100,
      y: Number($('lab-y').value) / 100,
      scale: Number($('lab-scale').value) / 100,
      facing: $('lab-facing').value
    };
    savePositions();
    updateLabControls();
    renderLab();
    if (!state.playing && state.currentEvent) drawFrame(state.currentEvent, 0);
    $('lab-save-note').textContent = 'Ajuste salvo automaticamente para ' + character.name + ' · ' + formatLabel(state.labExpression) + '.';
  }

  function downloadText(filename, content, type) {
    const blob = new Blob([content], { type: type || 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a'); link.href = url; link.download = filename;
    document.body.append(link); link.click(); link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
  }

  function bindEvents() {
    $('video-format').addEventListener('change', function () {
      const format = VIDEO_FORMATS[this.value] || VIDEO_FORMATS['9:16'];
      const wasPlaying = state.playing;
      if (wasPlaying) stopPlayback(false);
      W = format.width;
      H = format.height;
      canvas.width = W;
      canvas.height = H;
      $('stage-wrap').style.aspectRatio = W + ' / ' + H;
      $('resolution-pill').textContent = this.value + ' · ' + W + ' × ' + H;
      $('format-hint').textContent = this.value === '16:9' ? 'Paisagem · YouTube e telas horizontais' : 'Retrato · Shorts e vídeos verticais';
      if (state.events.length) renderPlaybackAt(state.playhead);
      else drawFrame(null, 0);
    });
    $('analyze-button').addEventListener('click', analyzeScript);
    $('load-example').addEventListener('click', function () {
      $('script-input').value = [
        'CENA.MOSTRAR: "Terra";',
        'TERRA.POS: 7;',
        'TERRA.WHT: 1.0;',
        'CENA.MOSTRAR: "Marte";',
        'MARTE.POS: 3;',
        'MARTE.WHT: 0.75;',
        'CENA.MOSTRAR: "Júpiter";',
        'JUPITER.POS: 6;',
        'JUPITER.WHT: 0.65;',
        'TERRA.DIRECIONAMENTO: "direito";',
        'TERRA.FALA: "Marte, você está me ouvindo?" @2.5;',
        'MARTE.DIRECIONAMENTO: "esquerdo";',
        'MARTE.FALA: "Estou ouvindo." @1.5;',
        'CENA.OCULTAR: "replacement", ["Esc"], "Marte";',
        'TERRA.ZOOM: "+", 2, 1.5;',
        'TERRA.PAUSA: 1.2;'
      ].join('\n');
      try { localStorage.setItem(STORAGE_SCRIPT, $('script-input').value); } catch (error) {}
      updateLineNumbers();
      analyzeScript();
    });
    $('play-button').addEventListener('click', playFromStart);
    $('stop-button').addEventListener('click', function () { stopPlayback(true); });
    $('timeline-scrubber').addEventListener('pointerdown', function () {
      state.seeking = true;
      if (state.playing) stopPlayback(false);
    });
    $('timeline-scrubber').addEventListener('input', function () {
      if (!state.events.length) return;
      state.seeking = true;
      if (state.playing) stopPlayback(false);
      const time = Math.max(0, Math.min(state.totalDuration, Number(this.value) || 0));
      state.playhead = time;
      renderPlaybackAt(time);
      this.value = String(time);
    });
    $('timeline-scrubber').addEventListener('change', function () {
      const time = Math.max(0, Math.min(state.totalDuration, Number(this.value) || 0));
      state.playhead = time;
      state.seeking = true;
      renderPlaybackAt(time);
      state.seeking = false;
    });
    $('export-button').addEventListener('click', exportAnimation);
    $('script-input').addEventListener('scroll', function () { $('line-numbers').scrollTop = this.scrollTop; });
    $('script-input').addEventListener('input', function () {
      updateLineNumbers();
      try { localStorage.setItem(STORAGE_SCRIPT, $('script-input').value); } catch (error) {}
      if ($('analyze-button').disabled) {
        state.analysisToken += 1;
        $('analyze-button').disabled = false;
        $('analyze-button').textContent = 'Analisar roteiro';
        $('play-button').disabled = !state.events.length;
        $('export-button').disabled = !state.events.length;
        $('stop-button').disabled = true;
        setDiagnostics('Roteiro alterado durante o carregamento. A análise anterior foi cancelada; clique novamente em Analisar roteiro.', 'info');
      }
    });
    $('timeline-list').addEventListener('click', function (event) {
      const item = event.target.closest('.timeline-item');
      if (!item) return;
      const target = state.events.find(function (entry) { return entry.id === Number(item.dataset.eventId); });
      if (!target) return;
      stopPlayback(true);
      state.playhead = target.startTime;
      $('timeline-scrubber').value = String(state.playhead);
      state.seeking = true;
      renderPlaybackAt(state.playhead);
      state.seeking = false;
    });
    document.querySelectorAll('.tab-button').forEach(function (button) {
      button.addEventListener('click', function () {
        document.querySelectorAll('.tab-button').forEach(function (b) { b.classList.toggle('active', b === button); });
        document.querySelectorAll('.tab-panel').forEach(function (panel) { panel.classList.toggle('active', panel.id === 'tab-' + button.dataset.tab); });
        if (button.dataset.tab === 'lab') { renderLab(); ensureLabAssets(); }
      });
    });
    $('lab-character').addEventListener('change', function () { setLabCharacter(this.value); });
    $('lab-expression').addEventListener('change', function () { state.labExpression = this.value; updateLabControls(); renderLab(); ensureLabAssets(); });
    $('lab-mouth').addEventListener('change', renderLab);
    ['lab-x', 'lab-y', 'lab-scale', 'lab-facing', 'lab-base-size', 'lab-base-x', 'lab-base-y'].forEach(function (id) {
      $(id).addEventListener('input', updateLabFromSliders);
      $(id).addEventListener('change', updateLabFromSliders);
    });
    $('lab-reset').addEventListener('click', function () {
      const character = state.characters.find(function (c) { return c.id === state.labCharacter; });
      if (state.positions[character.id]) delete state.positions[character.id][state.labExpression];
      savePositions(); updateLabControls(); renderLab();
      $('lab-save-note').textContent = 'Ajuste original restaurado para ' + character.name + '.';
    });
    $('lab-export').addEventListener('click', function () {
      downloadText('FGP-SIU2D-position-map-v3.json', JSON.stringify({ version: '3.0.0', coordinateSpace: 'normalized-to-canvas-and-character-base', positions: state.positions }, null, 2));
    });
  }

  async function initialize() {
    try {
      const response = await fetch(MANIFEST_URL, { cache: 'no-store' });
      if (!response.ok) throw new Error('Manifest HTTP ' + response.status);
      state.manifest = await response.json();
      state.characters = state.manifest.characters;
      state.characters.forEach(function (character) { state.byToken[character.token] = character; });
      // Carrega calibrações padrão dos personagens; ajustes locais do Position Lab têm prioridade.
      try {
        const calibrationResponse = await fetch('assets/calibration/default.json', { cache: 'no-store' });
        if (calibrationResponse.ok) {
          const calibration = await calibrationResponse.json();
          state.positions = calibration.positions || Object.create(null);
        }
      } catch (error) { state.positions = Object.create(null); }
      try {
        const saved = localStorage.getItem(STORAGE_POSITIONS);
        if (saved) {
          const localPositions = JSON.parse(saved) || Object.create(null);
          Object.keys(localPositions).forEach(function (characterId) {
            state.positions[characterId] = Object.assign(
              {},
              state.positions[characterId] || {},
              localPositions[characterId] || {}
            );
          });
        }
      } catch (error) { /* Mantém as calibrações padrão se o armazenamento local estiver inválido. */ }

      renderCharacterLibrary();
      $('lab-character').replaceChildren();
      state.characters.forEach(function (character) {
        const option = document.createElement('option'); option.value = character.id; option.textContent = character.name;
        $('lab-character').append(option);
      });
      setLabCharacter('terra');
      bindEvents();
      let savedScript = '';
      try { savedScript = localStorage.getItem(STORAGE_SCRIPT) || ''; } catch (error) {}
      $('script-input').value = savedScript || '';
      updateLineNumbers();
      drawFrame(null, 0);
      updateAssetNotice('Carregamento sob demanda', 'A engine carrega somente as imagens usadas no roteiro ou no Position Lab.', 'loading');
      setDiagnostics('Engine pronta. Escreva ou carregue um roteiro para validar e preparar os arquivos necessários.', 'success');
      if ($('script-input').value.trim()) analyzeScript();
    } catch (error) {
      setDiagnostics('Não foi possível iniciar a engine: ' + error.message + '. Abra pelo GitHub Pages ou por um servidor HTTP local.', 'error');
    }
  }

  initialize();
})();