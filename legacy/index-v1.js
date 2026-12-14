/* FGP SIU2D Animations Engine
 * v1.0.2 - SIU Script parser, preview timeline and verified MP4 exporter.
 */
(function () {
  'use strict';

  const CHARACTERS = [
    { id: 'terra', token: 'TERRA', name: 'Terra', color: '#39a96b', expressions: ['normal', 'assustada'] },
    { id: 'jupiter', token: 'JUPITER', name: 'Júpiter', color: '#d79a58', expressions: ['normal'] },
    { id: 'saturno', token: 'SATURNO', name: 'Saturno', color: '#c9a56b', expressions: ['normal'] },
    { id: 'marte', token: 'MARTE', name: 'Marte', color: '#c95d4a', expressions: ['normal'] },
    { id: 'lua', token: 'LUA', name: 'Lua', color: '#d4d8e3', expressions: ['normal', 'braba'] },
    { id: 'sol', token: 'SOL', name: 'Sol', color: '#f1b94d', expressions: ['normal', 'brabo'] },
    { id: 'venus', token: 'VENUS', name: 'Vênus', color: '#d58c55', expressions: ['normal', 'irritada'] },
    { id: 'mercurio', token: 'MERCURIO', name: 'Mercúrio', color: '#a9a29a', expressions: ['normal', 'interessado', 'oculos-escuros'] },
    { id: 'urano', token: 'URANO', name: 'Urano', color: '#70c8d7', expressions: ['normal'] },
    { id: 'plutao', token: 'PLUTAO', name: 'Plutão', color: '#9a7cbd', expressions: ['normal', 'contente'] },
    { id: 'ceres', token: 'CERES', name: 'Ceres', color: '#a9a9a9', expressions: ['normal'] }
  ];

  const EXAMPLE_SCRIPT = [
    '// Expressões permanecem ativas até serem alteradas.',
    'TERRA.EXPRESSAO: "assustada";',
    'TERRA.FALA: "Gente, vocês sabiam que eu tenho 4,54 bilhões de anos?";',
    'TERRA.PAUSA: 1.2;',
    'JUPITER.FALA: "ENTÃO SOMOS IDOSOS!" @2.2;',
    'LUA.EXPRESSAO: "braba";',
    'LUA.FALA: "EU NÃO TENHO CARA DE VELHA!";',
    'LUA.PAUSA: 0.8;',
    'MERCURIO.EXPRESSAO: "oculos-escuros";',
    'MERCURIO.FALA: "Calma, pedra espacial.";'
  ].join('\n');

  const state = {
    events: [],
    totalDuration: 0,
    playing: false,
    exporting: false,
    startTime: 0,
    rafId: 0,
    activeEventId: null,
    currentEvent: null,
    mediaReady: false,
    mediaMissing: true,
    mediaRequestId: 0,
    mediaCandidates: [],
    mediaCandidateIndex: 0,
    mediaCache: Object.create(null),
    currentMediaVideo: null,
    preloadPromise: null,
    mediaPreloading: false,
    preloadGeneration: 0,
    recorder: null,
    recorderChunks: [],
    exportCancelled: false,
    exportStopTimer: 0,
    exportRenderTimer: 0,
    captureTrack: null,
    canvasContext: null
  };

  const $ = function (id) { return document.getElementById(id); };
  const scriptInput = $('script-input');
  const canvas = $('preview-canvas');
  const ctx = canvas.getContext('2d');
  const sourceVideo = $('source-video');

  const CHARACTER_BY_TOKEN = {};
  CHARACTERS.forEach(function (character) {
    CHARACTER_BY_TOKEN[character.token] = character;
  });

  function normalizeToken(value) {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
  }

  function normalizeExpression(value) {
    const token = normalizeToken(value);
    const aliases = {
      NORMAL: 'normal',
      ASSUSTADA: 'assustada',
      ASSUSTADO: 'assustada',
      BRABA: 'braba',
      BRABO: 'brabo',
      INTERESSADO: 'interessado',
      INTERESSADA: 'interessado',
      OCULOS: 'oculos-escuros',
      OCULOSPRETOS: 'oculos-escuros',
      OCULOSDESOL: 'oculos-escuros',
      OCULOSESCUROS: 'oculos-escuros',
      CONTENTE: 'contente',
      IRRITADA: 'irritada'
    };
    return aliases[token] || String(value || '').trim().toLowerCase().replace(/\s+/g, '-');
  }

  function getCharacter(token) {
    const normalized = normalizeToken(token);
    if (normalized === 'JUPITER') return CHARACTER_BY_TOKEN.JUPITER;
    if (normalized === 'VENUS') return CHARACTER_BY_TOKEN.VENUS;
    if (normalized === 'MERCURIO') return CHARACTER_BY_TOKEN.MERCURIO;
    if (normalized === 'PLUTO' || normalized === 'PLUTAO') return CHARACTER_BY_TOKEN.PLUTAO;
    return CHARACTER_BY_TOKEN[normalized] || null;
  }

  function stripComment(line) {
    let quote = '';
    let escaped = false;
    for (let i = 0; i < line.length - 1; i += 1) {
      const char = line[i];
      if (escaped) { escaped = false; continue; }
      if (char === '\\') { escaped = true; continue; }
      if (quote) {
        if (char === quote) quote = '';
        continue;
      }
      if (char === '"' || char === "'") { quote = char; continue; }
      if (char === '/' && line[i + 1] === '/') return line.slice(0, i);
    }
    return line;
  }

  function splitArguments(input) {
    const result = [];
    let current = '';
    let quote = '';
    let escaped = false;
    for (let i = 0; i < input.length; i += 1) {
      const char = input[i];
      if (escaped) { current += char; escaped = false; continue; }
      if (char === '\\') { current += char; escaped = true; continue; }
      if (quote) {
        current += char;
        if (char === quote) quote = '';
        continue;
      }
      if (char === '"' || char === "'") { quote = char; current += char; continue; }
      if (char === ',') {
        result.push(current.trim());
        current = '';
      } else {
        current += char;
      }
    }
    if (current.trim() || result.length) result.push(current.trim());
    return result;
  }

  function readString(raw) {
    const value = String(raw || '').trim();
    if (value.length < 2) return null;
    const quote = value[0];
    if ((quote !== '"' && quote !== "'") || value[value.length - 1] !== quote) return null;
    const inner = value.slice(1, -1);
    return inner
      .replace(/\\n/g, '\n')
      .replace(/\\r/g, '\r')
      .replace(/\\t/g, '\t')
      .replace(/\\(["'\\])/g, '$1');
  }

  function parseDuration(raw) {
    if (raw === undefined || raw === null) return null;
    const normalized = String(raw).trim().replace(',', '.');
    if (!/^\d+(\.\d+)?$/.test(normalized)) return null;
    const value = Number(normalized);
    if (!Number.isFinite(value) || value <= 0 || value > 600) return null;
    return value;
  }

  function estimateSpeechDuration(text) {
    const words = String(text).trim().match(/\S+/g) || [];
    const punctuation = (String(text).match(/[,.!?;:…]/g) || []).length;
    const estimate = words.length / 2.7 + punctuation * 0.12;
    return Math.max(0.75, Math.min(30, estimate));
  }

  function validateExpression(character, expression, lineNumber, errors) {
    if (character.expressions.indexOf(expression) === -1) {
      errors.push('Linha ' + lineNumber + ': a expressão "' + expression + '" não existe para ' + character.name + '. Disponíveis: ' + character.expressions.join(', ') + '.');
      return false;
    }
    return true;
  }

  function parseScript(source) {
    const events = [];
    const errors = [];
    const expressionState = {};
    CHARACTERS.forEach(function (character) {
      expressionState[character.id] = 'normal';
    });

    const lines = String(source || '').split(/\r?\n/);

    function addEvent(character, type, expression, duration, text, lineNumber) {
      const safeDuration = duration || (type === 'fala' ? estimateSpeechDuration(text) : 1);
      events.push({
        id: events.length,
        characterId: character.id,
        characterName: character.name,
        type: type,
        expression: expression,
        duration: safeDuration,
        text: text || '',
        lineNumber: lineNumber,
        startTime: 0,
        endTime: 0
      });
    }

    lines.forEach(function (originalLine, index) {
      const lineNumber = index + 1;
      let line = stripComment(originalLine).trim();
      if (!line) return;
      line = line.replace(/[;,]\s*$/, '').trim();
      if (!line) return;

      const colonMatch = line.match(/^([A-ZÀ-Ü_]+)\s*\.\s*([A-ZÀ-Ü_]+)\s*:\s*(.*?)\s*$/i);
      const callMatch = line.match(/^([A-ZÀ-Ü_]+)\s*\.\s*([A-ZÀ-Ü_]+)\s*\((.*)\)\s*$/i);
      const commandMatch = colonMatch || callMatch;

      if (!commandMatch) {
        errors.push('Linha ' + lineNumber + ': comando não reconhecido. Exemplo: TERRA.FALA: "Olá!";');
        return;
      }

      const character = getCharacter(commandMatch[1]);
      if (!character) {
        errors.push('Linha ' + lineNumber + ': personagem "' + commandMatch[1] + '" não cadastrado.');
        return;
      }

      const command = normalizeToken(commandMatch[2]);
      const isCall = Boolean(callMatch);
      const rawValue = commandMatch[3].trim();

      if (command === 'EXPRESSAO') {
        let rawExpression = rawValue;
        if (isCall) {
          const args = splitArguments(rawValue);
          rawExpression = args[0] || '';
        }
        const parsedExpression = readString(rawExpression);
        const expression = normalizeExpression(parsedExpression === null ? rawExpression : parsedExpression);
        if (!validateExpression(character, expression, lineNumber, errors)) return;
        expressionState[character.id] = expression;
        return;
      }

      if (command === 'FALA') {
        let text = '';
        let duration = null;
        let expression = expressionState[character.id];

        if (isCall) {
          const args = splitArguments(rawValue);
          const parsedText = readString(args[0]);
          if (parsedText === null) {
            errors.push('Linha ' + lineNumber + ': FALA precisa receber um texto entre aspas.');
            return;
          }
          text = parsedText;
          if (args[1]) {
            const possibleDuration = parseDuration(args[1]);
            if (possibleDuration !== null) {
              duration = possibleDuration;
            } else {
              const inlineExpression = normalizeExpression(readString(args[1]) || args[1]);
              if (!validateExpression(character, inlineExpression, lineNumber, errors)) return;
              expression = inlineExpression;
              expressionState[character.id] = expression;
            }
          }
          if (args[2]) {
            duration = parseDuration(args[2]);
            if (duration === null) {
              errors.push('Linha ' + lineNumber + ': duração inválida. Use um número maior que zero, como 2.5.');
              return;
            }
          }
        } else {
          const match = rawValue.match(/^("(?:\\.|[^"])*"|'(?:\\.|[^'])*')(?:\s*@\s*(\d+(?:[.,]\d+)?))?$/);
          if (!match) {
            errors.push('Linha ' + lineNumber + ': use aspas no texto. Duração manual opcional: TERRA.FALA: "Olá!" @2.5;');
            return;
          }
          text = readString(match[1]);
          if (match[2]) {
            duration = parseDuration(match[2]);
            if (duration === null) {
              errors.push('Linha ' + lineNumber + ': duração inválida.');
              return;
            }
          }
        }

        if (!String(text).trim()) {
          errors.push('Linha ' + lineNumber + ': a fala não pode estar vazia.');
          return;
        }
        addEvent(character, 'fala', expression, duration || estimateSpeechDuration(text), text, lineNumber);
        return;
      }

      if (command === 'PAUSA') {
        let duration = null;
        let expression = expressionState[character.id];

        if (isCall) {
          const args = splitArguments(rawValue);
          if (args.length > 1) {
            const inlineExpression = normalizeExpression(readString(args[0]) || args[0]);
            if (!validateExpression(character, inlineExpression, lineNumber, errors)) return;
            expression = inlineExpression;
            expressionState[character.id] = expression;
            duration = parseDuration(args[1]);
          } else {
            duration = parseDuration(args[0]);
          }
        } else {
          duration = parseDuration(rawValue);
        }

        if (duration === null) {
          errors.push('Linha ' + lineNumber + ': PAUSA precisa de uma duração válida em segundos. Exemplo: TERRA.PAUSA: 1.5;');
          return;
        }
        addEvent(character, 'pausa', expression, duration, '', lineNumber);
        return;
      }

      errors.push('Linha ' + lineNumber + ': comando "' + commandMatch[2] + '" não existe. Use FALA, PAUSA ou EXPRESSAO.');
    });

    let cursor = 0;
    events.forEach(function (event) {
      event.startTime = cursor;
      cursor += event.duration;
      event.endTime = cursor;
    });

    return { events: events, errors: errors, totalDuration: cursor };
  }

  function formatTime(seconds) {
    const safe = Math.max(0, Number(seconds) || 0);
    const minutes = Math.floor(safe / 60);
    const remaining = safe - minutes * 60;
    return String(minutes).padStart(2, '0') + ':' + remaining.toFixed(1).padStart(4, '0');
  }

  function formatLabel(value) {
    return String(value || '')
      .split('-')
      .map(function (part) { return part.charAt(0).toUpperCase() + part.slice(1); })
      .join(' ');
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

  function renderCharacterLibrary() {
    const grid = $('character-grid');
    grid.replaceChildren();
    $('library-count').textContent = CHARACTERS.length + ' personagens cadastrados';
    CHARACTERS.forEach(function (character) {
      const card = document.createElement('article');
      card.className = 'character-card';
      const heading = document.createElement('div');
      heading.className = 'character-card-heading';
      const dot = document.createElement('span');
      dot.className = 'planet-dot';
      dot.style.background = character.color;
      const name = document.createElement('strong');
      name.textContent = character.name;
      heading.append(dot, name);
      const expressions = document.createElement('div');
      expressions.className = 'expression-tags';
      character.expressions.forEach(function (expression) {
        const tag = document.createElement('span');
        tag.className = 'expression-tag';
        tag.textContent = formatLabel(expression);
        expressions.append(tag);
      });
      card.append(heading, expressions);
      grid.append(card);
    });
  }

  function renderTimeline(events, totalDuration) {
    const list = $('timeline-list');
    list.replaceChildren();
    $('timeline-empty').hidden = events.length > 0;
    $('timeline-total').textContent = events.length + (events.length === 1 ? ' segmento' : ' segmentos');

    events.forEach(function (event, index) {
      const item = document.createElement('article');
      item.className = 'timeline-item';
      item.dataset.eventId = String(event.id);

      const marker = document.createElement('span');
      marker.className = 'timeline-marker ' + event.type;
      marker.textContent = String(index + 1).padStart(2, '0');

      const content = document.createElement('div');
      content.className = 'timeline-content';
      const top = document.createElement('div');
      top.className = 'timeline-content-top';
      const title = document.createElement('strong');
      title.textContent = event.characterName + ' · ' + (event.type === 'fala' ? 'Fala' : 'Pausa');
      const timing = document.createElement('span');
      timing.textContent = event.duration.toFixed(2).replace('.', ',') + ' s';
      top.append(title, timing);
      const detail = document.createElement('p');
      detail.textContent = event.type === 'fala' ? event.text : 'Silêncio · expressão ' + formatLabel(event.expression);
      const meta = document.createElement('small');
      meta.textContent = formatLabel(event.expression) + ' · ' + formatTime(event.startTime) + ' → ' + formatTime(event.endTime);
      content.append(top, detail, meta);

      const bar = document.createElement('div');
      bar.className = 'timeline-bar';
      const fill = document.createElement('span');
      fill.style.width = Math.max(2, totalDuration > 0 ? (event.duration / totalDuration) * 100 : 2) + '%';
      fill.className = event.type;
      bar.append(fill);

      item.append(marker, content, bar);
      list.append(item);
    });
  }

  function updateStats(result) {
    $('duration-stat').textContent = formatTime(result.totalDuration);
    $('commands-stat').textContent = String(result.events.length);
    $('current-time').textContent = '00:00.0 / ' + formatTime(result.totalDuration);
    $('timeline-total').textContent = result.events.length + (result.events.length === 1 ? ' segmento' : ' segmentos');
  }

  function clearCurrentMedia() {
    state.mediaRequestId += 1;
    state.preloadGeneration += 1;
    state.mediaPreloading = false;
    state.mediaReady = false;
    state.mediaMissing = true;
    state.currentEvent = null;
    state.activeEventId = null;
    state.currentMediaVideo = null;
    Object.keys(state.mediaCache).forEach(function (key) {
      const entry = state.mediaCache[key];
      if (entry && entry.video) entry.video.pause();
    });
    state.mediaCache = Object.create(null);
    $('asset-notice').classList.remove('assets-loaded');
    $('asset-notice').querySelector('strong').textContent = 'Vídeos ainda não preparados';
    $('asset-notice').querySelector('p').textContent = 'Analise um roteiro para preparar os clipes antes da reprodução.';
  }

  function analyzeScript() {
    stopPlayback();
    const result = parseScript(scriptInput.value);
    if (result.errors.length) {
      state.events = [];
      state.totalDuration = 0;
      clearCurrentMedia();
      renderTimeline([], 0);
      $('play-button').disabled = true;
      $('export-button').disabled = true;
      $('stop-button').disabled = true;
      setDiagnostics(result.errors[0] + (result.errors.length > 1 ? ' (+' + (result.errors.length - 1) + ' erro(s))' : ''), 'error');
      updateStats({ events: [], totalDuration: 0 });
      drawFrame(null);
      return false;
    }

    if (!result.events.length) {
      state.events = [];
      state.totalDuration = 0;
      clearCurrentMedia();
      updateStats({ events: [], totalDuration: 0 });
      setDiagnostics('Nenhum comando de animação foi encontrado. Adicione uma fala ou pausa.', 'error');
      $('play-button').disabled = true;
      $('export-button').disabled = true;
      renderTimeline([], 0);
      drawFrame(null);
      return false;
    }

    state.events = result.events;
    state.totalDuration = result.totalDuration;
    renderTimeline(state.events, state.totalDuration);
    updateStats(result);
    $('play-button').disabled = true;
    $('export-button').disabled = true;
    $('stage-placeholder').classList.add('hidden');
    setDiagnostics('Preparando ' + result.events.length + ' segmento(s): carregando todos os vídeos antes da reprodução...', 'info');
    state.preloadPromise = preloadMediaForEvents(state.events).then(function (summary) {
      if (!state.events.length || state.events !== result.events || summary.generation !== state.preloadGeneration) return;
      setActiveEvent(state.events[0]);
      drawFrame(state.events[0]);
      $('play-button').disabled = false;
      $('export-button').disabled = false;
      const missingText = summary.missing
        ? ' ' + summary.missing + ' clipe(s) não encontrado(s); esses trechos ficarão pretos.'
        : ' Todos os clipes estão prontos.';
      setDiagnostics('Pré-carregamento concluído: ' + summary.ready + ' clipe(s) pronto(s).' + missingText, summary.missing ? 'info' : 'success');
    });
    setActiveEvent(state.events[0]);
    drawFrame(state.events[0]);
    return true;
  }

  function getAssetPath(characterId, expression, type, extension) {
    return 'assets/characters/' + characterId + '/' + expression + '/' + type + '.' + extension;
  }

  function mediaKey(event) {
    return [event.characterId, event.expression, event.type].join('|');
  }

  function loadEventMedia(event) {
    const key = mediaKey(event);
    if (state.mediaCache[key]) return state.mediaCache[key].promise;

    const video = document.createElement('video');
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.preload = 'auto';

    const entry = { video: video, ready: false, missing: false, promise: null };
    state.mediaCache[key] = entry;

    entry.promise = new Promise(function (resolve) {
      let candidateIndex = 0;
      const candidates = [
        getAssetPath(event.characterId, event.expression, event.type, 'mp4'),
        getAssetPath(event.characterId, event.expression, event.type, 'webm')
      ];
      let settled = false;
      let timeoutId = 0;

      function finish(missing) {
        if (settled) return;
        settled = true;
        if (timeoutId) clearTimeout(timeoutId);
        video.onloadeddata = null;
        video.onerror = null;
        entry.ready = !missing && video.readyState >= 2;
        entry.missing = missing || !entry.ready;
        resolve(entry);
      }

      function tryCandidate() {
        video.onloadeddata = function () { finish(false); };
        video.onerror = function () {
          candidateIndex += 1;
          if (candidateIndex < candidates.length) {
            video.src = candidates[candidateIndex];
            video.load();
          } else {
            finish(true);
          }
        };
        video.src = candidates[candidateIndex];
        video.load();
      }

      timeoutId = setTimeout(function () { finish(true); }, 20000);
      tryCandidate();
    });

    return entry.promise;
  }

  async function preloadMediaForEvents(events) {
    const generation = ++state.preloadGeneration;
    state.mediaPreloading = true;
    state.mediaCache = Object.create(null);
    const uniqueEvents = [];
    const seen = Object.create(null);
    events.forEach(function (event) {
      const key = mediaKey(event);
      if (!seen[key]) {
        seen[key] = true;
        uniqueEvents.push(event);
      }
    });

    let nextIndex = 0;
    let ready = 0;
    let missing = 0;
    const workerCount = Math.min(4, uniqueEvents.length);
    const workers = Array.from({ length: workerCount }, async function () {
      while (nextIndex < uniqueEvents.length) {
        const event = uniqueEvents[nextIndex];
        nextIndex += 1;
        const entry = await loadEventMedia(event);
        if (entry.ready) ready += 1;
        else missing += 1;
      }
    });

    await Promise.all(workers);
    if (generation === state.preloadGeneration) state.mediaPreloading = false;
    return { ready: ready, missing: missing, total: uniqueEvents.length, generation: generation };
  }

  function setActiveEvent(event) {
    const previousVideo = state.currentMediaVideo;
    state.currentEvent = event;
    state.activeEventId = event ? event.id : null;
    if (!event) {
      state.currentMediaVideo = null;
      state.mediaReady = false;
      state.mediaMissing = true;
      return;
    }

    $('current-speaker').textContent = event.characterName.toUpperCase() + ' · ' + formatLabel(event.expression).toUpperCase() + ' · ' + event.type.toUpperCase();
    const entry = state.mediaCache[mediaKey(event)];
    state.currentMediaVideo = entry && entry.ready ? entry.video : null;
    if (previousVideo && previousVideo !== state.currentMediaVideo) previousVideo.pause();
    if (state.currentMediaVideo && previousVideo !== state.currentMediaVideo) {
      try { state.currentMediaVideo.currentTime = 0; } catch (error) {}
    }
    state.mediaReady = Boolean(state.currentMediaVideo);
    state.mediaMissing = !state.mediaReady;

    if (state.mediaReady) {
      const video = state.currentMediaVideo;
      video.loop = true;
      video.muted = true;
      if (state.playing && video.paused) video.play().catch(function () {});
      $('asset-notice').classList.add('assets-loaded');
      $('asset-notice').querySelector('strong').textContent = 'Animação pré-carregada';
      $('asset-notice').querySelector('p').textContent = 'O clipe de ' + event.characterName + ' (' + formatLabel(event.expression) + ') já está preparado para troca instantânea.';
    } else {
      $('asset-notice').classList.remove('assets-loaded');
      $('asset-notice').querySelector('strong').textContent = state.mediaPreloading ? 'Preparando vídeos...' : 'Vídeo não encontrado';
      $('asset-notice').querySelector('p').textContent = state.mediaPreloading
        ? 'Todos os segmentos estão sendo carregados antes de iniciar.'
        : 'Não encontrei o MP4 nem o WebM desta expressão. O quadro permanecerá preto.';
    }
  }

  function drawBackground() {
    // O quadro inteiro começa sempre em preto puro.
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  function wrapSubtitleText(text, maxWidth) {
    const words = String(text || '').trim().split(/\s+/).filter(Boolean);
    const lines = [];
    let line = '';

    words.forEach(function (word) {
      const candidate = line ? line + ' ' + word : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        line = candidate;
        return;
      }

      if (line) lines.push(line);
      if (ctx.measureText(word).width <= maxWidth) {
        line = word;
        return;
      }

      // Divide palavras excepcionalmente longas sem ultrapassar a área segura.
      let part = '';
      Array.from(word).forEach(function (character) {
        if (part && ctx.measureText(part + character).width > maxWidth) {
          lines.push(part);
          part = character;
        } else {
          part += character;
        }
      });
      line = part;
    });

    if (line) lines.push(line);
    return lines;
  }

  function drawSubtitle(event) {
    if (!event || event.type !== 'fala' || !event.text) return;

    const maxWidth = canvas.width - 160;
    const maxTextHeight = 330;
    let fontSize = 56;
    let lines = [];

    // Reduz a fonte automaticamente até todas as linhas caberem.
    while (fontSize >= 32) {
      ctx.font = '700 ' + fontSize + 'px system-ui, -apple-system, "Segoe UI", sans-serif';
      lines = wrapSubtitleText(event.text, maxWidth);
      const lineHeight = Math.round(fontSize * 1.24);
      if (lines.length * lineHeight <= maxTextHeight) break;
      fontSize -= 2;
    }

    const lineHeight = Math.round(fontSize * 1.24);
    const paddingX = 42;
    const paddingY = 34;
    const boxHeight = lines.length * lineHeight + paddingY * 2;
    const boxWidth = canvas.width - 80;
    const boxX = 40;
    const boxY = canvas.height - boxHeight - 100;

    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.78)';
    ctx.fillRect(boxX, boxY, boxWidth, boxHeight);
    ctx.font = '700 ' + fontSize + 'px system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.95)';
    ctx.shadowBlur = 8;

    lines.forEach(function (line, index) {
      const y = boxY + paddingY + lineHeight * index + lineHeight / 2;
      ctx.fillText(line, canvas.width / 2, y, maxWidth);
    });
    ctx.restore();
  }

  function drawFrame(event) {
    if (!ctx) return;

    drawBackground();
    const video = state.currentMediaVideo;
    if (event && state.mediaReady && video && video.readyState >= 2 &&
        video.videoWidth > 0 && video.videoHeight > 0) {
      // "Contain": mostra o clipe inteiro, sem cortes nem deformação.
      const scale = Math.min(
        canvas.width / video.videoWidth,
        canvas.height / video.videoHeight
      );
      const width = video.videoWidth * scale;
      const height = video.videoHeight * scale;
      const x = (canvas.width - width) / 2;
      const y = (canvas.height - height) / 2;
      ctx.drawImage(video, x, y, width, height);
    }

    // O nome faz parte do próprio canvas e, portanto, também do WebM.
    if (event) {
      const headerHeight = 132;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.68)';
      ctx.fillRect(0, 0, canvas.width, headerHeight);
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 62px system-ui, -apple-system, "Segoe UI", sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
      ctx.shadowBlur = 12;
      ctx.fillText(event.characterName.toUpperCase(), canvas.width / 2, headerHeight / 2, canvas.width - 100);
      ctx.restore();
    }

    // Legenda da fala no rodapé, com quebra automática e fonte adaptável.
    drawSubtitle(event);
  }

  function findEventAt(time) {
    for (let i = 0; i < state.events.length; i += 1) {
      if (time >= state.events[i].startTime && time < state.events[i].endTime) return state.events[i];
    }
    return state.events[state.events.length - 1] || null;
  }

  function updatePlaybackUI(elapsed) {
    $('current-time').textContent = formatTime(elapsed) + ' / ' + formatTime(state.totalDuration);

    if (state.exporting) {
      const percentage = state.totalDuration > 0
        ? Math.max(0, Math.min(100, (elapsed / state.totalDuration) * 100))
        : 0;
      const roundedPercentage = Math.floor(percentage);
      const progressBar = $('export-progress-bar');
      const progressPercent = $('export-progress-percent');
      const progressLabel = $('export-progress-label');

      if (progressBar) progressBar.style.width = percentage + '%';
      if (progressPercent) progressPercent.textContent = roundedPercentage + '%';
      if (progressLabel) {
        progressLabel.textContent = 'Renderizando ' + formatTime(elapsed) + ' / ' + formatTime(state.totalDuration);
      }
      const progressTrack = $('export-progress-track');
      if (progressTrack) progressTrack.setAttribute('aria-valuenow', String(roundedPercentage));
    }
  }

  function finishPlayback() {
    state.playing = false;
    if (state.rafId) cancelAnimationFrame(state.rafId);
    state.rafId = 0;
    if (state.currentMediaVideo) state.currentMediaVideo.pause();
    $('play-button').disabled = false;
    $('stop-button').disabled = true;
    // A prévia pode terminar independentemente da gravação.
    // O MediaRecorder é encerrado pelo temporizador dedicado da exportação.
    updatePlaybackUI(state.totalDuration);
  }

  function renderPlaybackAt(elapsed) {
    if (!state.playing) return;
    const safeElapsed = Math.min(Math.max(0, elapsed), state.totalDuration);
    const event = findEventAt(safeElapsed);
    if (event && event.id !== state.activeEventId) setActiveEvent(event);
    if (event && state.mediaReady && state.currentMediaVideo && state.currentMediaVideo.paused) {
      state.currentMediaVideo.play().catch(function () {});
    }
    drawFrame(event);
    updatePlaybackUI(safeElapsed);
    if (safeElapsed >= state.totalDuration) {
      finishPlayback();
      if (state.exporting && state.recorder && state.recorder.state !== 'inactive') {
        if (state.exportRenderTimer) clearInterval(state.exportRenderTimer);
        state.exportRenderTimer = 0;
        state.exportStopTimer = setTimeout(function () {
          if (state.recorder && state.recorder.state !== 'inactive') state.recorder.stop();
        }, 300);
      }
    }
  }

  function playbackFrame(now) {
    if (!state.playing) return;
    renderPlaybackAt((now - state.startTime) / 1000);
    if (state.playing) state.rafId = requestAnimationFrame(playbackFrame);
  }

  function playFromStart(isExport) {
    if (!state.events.length) return;
    if (state.playing) finishPlayback();
    state.playing = true;
    state.startTime = performance.now();
    state.activeEventId = null;
    $('stage-placeholder').classList.add('hidden');
    $('play-button').disabled = true;
    $('stop-button').disabled = false;
    const first = state.events[0];
    if (state.currentMediaVideo) {
      state.currentMediaVideo.pause();
      try { state.currentMediaVideo.currentTime = 0; } catch (error) {}
    }
    setActiveEvent(first);
    drawFrame(first);
    if (!isExport) state.rafId = requestAnimationFrame(playbackFrame);
  }

  function stopPlayback() {
    if (state.playing) {
      state.playing = false;
      if (state.rafId) cancelAnimationFrame(state.rafId);
      state.rafId = 0;
      if (state.currentMediaVideo) state.currentMediaVideo.pause();
      $('play-button').disabled = !state.events.length;
      $('stop-button').disabled = true;
    }

    // Se a exportação for interrompida antes do fim, finalize o MediaRecorder
    // para liberar a captura e permitir uma nova exportação.
    if (state.exporting && state.recorder && state.recorder.state !== 'inactive') {
      state.exportCancelled = true;
      if (state.exportStopTimer) clearTimeout(state.exportStopTimer);
      if (state.exportRenderTimer) clearInterval(state.exportRenderTimer);
      state.exportStopTimer = 0;
      state.exportRenderTimer = 0;
      state.recorder.stop();
    }
  }

  let mediabunnyModulePromise = null;

  async function convertWebMBlobToMP4(webmBlob) {
    // Carrega a build ESM no navegador. O arquivo .cjs do CDN foi servido
    // com MIME application/node e o Chrome recusou executá-lo como script.
    if (!mediabunnyModulePromise) {
      mediabunnyModulePromise = import('https://esm.sh/mediabunny@1.66.7')
        .catch(function (error) {
          mediabunnyModulePromise = null;
          throw new Error('Não foi possível carregar o conversor MP4: ' + error.message);
        });
    }
    const media = await mediabunnyModulePromise;

    const input = new media.Input({
      source: new media.BlobSource(webmBlob),
      formats: media.ALL_FORMATS
    });
    const target = new media.BufferTarget();
    const output = new media.Output({
      format: new media.Mp4OutputFormat({ fastStart: 'in-memory' }),
      target: target
    });

    const conversion = await media.Conversion.init({
      input: input,
      output: output,
      video: {
        codec: 'avc',
        quality: new media.Quality({ bitrate: 8000000 })
      },
      audio: { discard: true }
    });

    if (!conversion.isValid) {
      throw new Error('O navegador não conseguiu preparar a conversão H.264.');
    }

    conversion.onProgress = function (progress) {
      const percentage = Math.floor(Math.max(0, Math.min(1, progress)) * 100);
      const progressBar = $('export-progress-bar');
      const progressPercent = $('export-progress-percent');
      const progressLabel = $('export-progress-label');
      const progressTrack = $('export-progress-track');

      if (progressBar) progressBar.style.width = percentage + '%';
      if (progressPercent) progressPercent.textContent = percentage + '%';
      if (progressLabel) progressLabel.textContent = 'Convertendo e finalizando MP4...';
      if (progressTrack) progressTrack.setAttribute('aria-valuenow', String(percentage));
    };

    await conversion.execute();

    const bytes = target.buffer;
    if (!bytes || !bytes.byteLength) {
      throw new Error('O conversor não produziu dados de vídeo.');
    }

    const mp4Blob = new Blob([bytes], { type: 'video/mp4' });
    const verificationInput = new media.Input({
      source: new media.BlobSource(mp4Blob),
      formats: media.ALL_FORMATS
    });
    const verifiedDuration = await verificationInput.computeDuration();

    if (!Number.isFinite(verifiedDuration) || verifiedDuration <= 0) {
      throw new Error('O MP4 final não apresentou uma duração válida.');
    }

    const expectedDuration = state.totalDuration;
    const allowedDifference = Math.max(1.5, expectedDuration * 0.015);
    if (verifiedDuration < expectedDuration - allowedDifference) {
      throw new Error(
        'A duração validada foi ' + verifiedDuration.toFixed(2) +
        ' s, mas o roteiro exige aproximadamente ' + expectedDuration.toFixed(2) +
        ' s. O arquivo foi bloqueado para evitar um vídeo cortado.'
      );
    }

    return { blob: mp4Blob, duration: verifiedDuration };
  }

  function exportAnimation() {
    if (!state.events.length) return;
    if (!canvas.captureStream || typeof MediaRecorder === 'undefined') {
      setDiagnostics('Este navegador não oferece a captura de vídeo necessária. Tente uma versão atualizada do Chrome ou Edge.', 'error');
      return;
    }
    if (state.exporting) return;

    // Se a prévia já estiver em reprodução, encerre-a antes de iniciar o recorder.
    if (state.playing) stopPlayback();

    // A captura temporária usa WebM. O MP4 final é recriado e finalizado
    // pelo Mediabunny, evitando depender do MP4 fragmentado do MediaRecorder.
    const supportedTypes = [
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm'
    ];
    const mimeType = supportedTypes.find(function (type) {
      return MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(type);
    }) || '';

    if (!mimeType) {
      setDiagnostics('Este navegador não oferece gravação temporária WebM. Nenhum arquivo foi exportado.', 'error');
      return;
    }

    let stream;
    try {
      stream = canvas.captureStream(0);
      state.captureTrack = stream.getVideoTracks()[0] || null;
      if (!state.captureTrack || typeof state.captureTrack.requestFrame !== 'function') {
        stream.getTracks().forEach(function (track) { track.stop(); });
        stream = canvas.captureStream(30);
        state.captureTrack = null;
      }
      state.recorderChunks = [];
      state.recorder = new MediaRecorder(stream, {
        mimeType: mimeType,
        videoBitsPerSecond: 8000000
      });
    } catch (error) {
      if (stream) stream.getTracks().forEach(function (track) { track.stop(); });
      setDiagnostics('Não foi possível iniciar a exportação: ' + error.message, 'error');
      return;
    }

    let recorderFailed = false;
    state.exportCancelled = false;
    state.exporting = true;
    $('export-button').disabled = true;
    $('export-progress').hidden = false;
    $('export-progress-label').textContent = 'Renderizando ' + formatTime(state.totalDuration) + ' de animação...';
    $('export-progress-percent').textContent = '0%';
    $('export-progress-bar').style.width = '0%';
    $('export-progress-track').setAttribute('aria-valuenow', '0');
    $('play-button').disabled = true;

    state.recorder.ondataavailable = function (event) {
      if (event.data && event.data.size > 0) state.recorderChunks.push(event.data);
    };

    state.recorder.onerror = function (event) {
      recorderFailed = true;
      setDiagnostics('Falha durante a gravação: ' + (event.error ? event.error.message : 'erro desconhecido') + '.', 'error');
    };

    state.recorder.onstop = async function () {
      if (state.exportStopTimer) clearTimeout(state.exportStopTimer);
      if (state.exportRenderTimer) clearInterval(state.exportRenderTimer);
      state.exportStopTimer = 0;
      state.exportRenderTimer = 0;
      state.captureTrack = null;

      const recordedMimeType = state.recorder && state.recorder.mimeType
        ? state.recorder.mimeType
        : mimeType;
      const recordingBlob = new Blob(state.recorderChunks, {
        type: recordedMimeType || 'video/webm'
      });
      stream.getTracks().forEach(function (track) { track.stop(); });

      const wasCancelled = state.exportCancelled;
      state.exportCancelled = false;

      try {
        if (wasCancelled) {
          setDiagnostics('Exportação interrompida. Nenhum arquivo parcial foi baixado.', 'info');
          return;
        }
        if (recorderFailed) {
          throw new Error('A gravação temporária falhou antes da conversão.');
        }
        if (!recordingBlob.size) {
          throw new Error('A gravação temporária ficou vazia.');
        }

        state.recorderChunks = [];
        $('export-progress-label').textContent = 'Finalizando MP4 e verificando a duração...';
        $('export-progress-percent').textContent = '0%';
        $('export-progress-bar').style.width = '0%';
        $('export-progress-track').setAttribute('aria-valuenow', '0');
        setDiagnostics('Renderização concluída. Convertendo e validando o MP4 final...', 'info');

        const result = await convertWebMBlobToMP4(recordingBlob);
        const url = URL.createObjectURL(result.blob);
        const link = document.createElement('a');
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        link.href = url;
        link.download = 'FGP-SIU2D-' + stamp + '.mp4';
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 60000);

        setDiagnostics(
          'MP4 concluído e validado: ' + formatTime(result.duration) + '. Pronto para importar no CapCut.',
          'success'
        );
      } catch (error) {
        setDiagnostics(
          'A conversão/verificação do MP4 falhou: ' + error.message +
          ' Nenhum arquivo incompleto foi baixado.',
          'error'
        );
      } finally {
        state.recorderChunks = [];
        state.exporting = false;
        state.recorder = null;
        $('export-button').disabled = false;
        $('export-progress').hidden = true;
      }
    };

    state.recorder.start(250);
    playFromStart(true);

    // O relógio de renderização permanece igual ao fluxo anterior.
    // Mantemos a aba visível durante a exportação para evitar throttling do navegador.
    state.exportRenderTimer = setInterval(function () {
      if (!state.playing || !state.exporting) return;
      const elapsed = (performance.now() - state.startTime) / 1000;
      renderPlaybackAt(elapsed);
      if (state.captureTrack && typeof state.captureTrack.requestFrame === 'function') {
        state.captureTrack.requestFrame();
      }
    }, 1000 / 30);
  }

  function bindEvents() {
    $('analyze-button').addEventListener('click', analyzeScript);
    $('load-example').addEventListener('click', function () {
      scriptInput.value = EXAMPLE_SCRIPT;
      try { localStorage.setItem('fgp-siu2d-script', EXAMPLE_SCRIPT); } catch (error) {}
      analyzeScript();
    });
    $('play-button').addEventListener('click', playFromStart);
    $('stop-button').addEventListener('click', stopPlayback);
    $('export-button').addEventListener('click', exportAnimation);

    scriptInput.addEventListener('input', function () {
      try { localStorage.setItem('fgp-siu2d-script', scriptInput.value); } catch (error) {}
    });

    $('timeline-list').addEventListener('click', function (event) {
      const item = event.target.closest('.timeline-item');
      if (!item) return;
      const target = state.events.find(function (entry) { return entry.id === Number(item.dataset.eventId); });
      if (!target) return;
      stopPlayback();
      setActiveEvent(target);
      drawFrame(target);
      $('current-time').textContent = formatTime(target.startTime) + ' / ' + formatTime(state.totalDuration);
    });
  }

  function initialize() {
    renderCharacterLibrary();
    bindEvents();
    let savedScript = '';
    try { savedScript = localStorage.getItem('fgp-siu2d-script') || ''; } catch (error) {}
    scriptInput.value = savedScript || EXAMPLE_SCRIPT;
    drawFrame(null);
    analyzeScript();
  }

  initialize();
})();