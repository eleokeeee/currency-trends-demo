import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { CanvasError, createCanvas, joinSession } from '@github/copilot-sdk/extension';
import declaration from './extension.json' with { type: 'json' };

const appHtml = await readFile(new URL('./app.html', import.meta.url), 'utf8');
const supportedPeriods = new Set(['1D', '1W', '1M', '1Y']);
const supportedCurrencies = new Set(['USD', 'EUR', 'GBP', 'JPY']);
const instances = new Map();

function defaultState() {
  return {
    period: '1M',
    currencies: ['USD', 'EUR', 'GBP', 'JPY'],
  };
}

function assertInstanceId(instanceId) {
  if (typeof instanceId !== 'string' || instanceId.length === 0) {
    throw new CanvasError('INVALID_INSTANCE', 'A valid instanceId is required.');
  }
}

function sendJson(response, status, value) {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  response.end(JSON.stringify(value));
}

async function readJson(request) {
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 16_384) {
      throw new CanvasError('INVALID_REQUEST', 'Request body is too large.');
    }
  }

  try {
    return JSON.parse(body);
  } catch {
    throw new CanvasError('INVALID_REQUEST', 'Request body must be valid JSON.');
  }
}

function validateStatePatch(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new CanvasError('INVALID_REQUEST', 'State patch must be an object.');
  }

  const keys = Object.keys(input);
  if (keys.some(key => key !== 'period' && key !== 'currencies')) {
    throw new CanvasError('INVALID_REQUEST', 'State patch contains unsupported fields.');
  }

  if (input.period !== undefined && !supportedPeriods.has(input.period)) {
    throw new CanvasError('INVALID_PERIOD', 'Period must be one of 1D, 1W, 1M, or 1Y.');
  }

  if (input.currencies !== undefined) {
    if (!Array.isArray(input.currencies) || input.currencies.some(currency => !supportedCurrencies.has(currency))) {
      throw new CanvasError('INVALID_CURRENCIES', 'Currencies must contain supported currency codes.');
    }
    if (new Set(input.currencies).size !== input.currencies.length) {
      throw new CanvasError('INVALID_CURRENCIES', 'Currencies cannot contain duplicates.');
    }
  }

  return input;
}

function createServer(state) {
  return http.createServer(async (request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');

    if (request.method === 'GET' && (url.pathname === '/' || url.pathname === '/app.html')) {
      response.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
      });
      response.end(appHtml.replace('<script>', '<script>window.CURRENCY_CANVAS = true;</script><script>'));
      return;
    }

    if (request.method === 'GET' && url.pathname === '/api/state') {
      sendJson(response, 200, state);
      return;
    }

    if (request.method === 'POST' && url.pathname === '/api/state') {
      try {
        const patch = validateStatePatch(await readJson(request));
        if (patch.period !== undefined) {
          state.period = patch.period;
        }
        if (patch.currencies !== undefined) {
          state.currencies = patch.currencies;
        }
        sendJson(response, 200, state);
      } catch (error) {
        if (error instanceof CanvasError) {
          sendJson(response, 400, { error: error.code, message: error.message });
        } else {
          sendJson(response, 500, { error: 'INTERNAL_ERROR', message: 'Unable to update state.' });
        }
      }
      return;
    }

    sendJson(response, 404, { error: 'NOT_FOUND', message: 'Route not found.' });
  });
}

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });
}

async function closeServer(instance) {
  if (!instance?.server.listening) {
    return;
  }
  await new Promise((resolve, reject) => {
    instance.server.close(error => error ? reject(error) : resolve());
  });
}

function updatePeriod(state, period) {
  if (!supportedPeriods.has(period)) {
    throw new CanvasError('INVALID_PERIOD', 'Period must be one of 1D, 1W, 1M, or 1Y.');
  }
  state.period = period;
  return { period: state.period };
}

function toggleCurrency(state, currency) {
  if (!supportedCurrencies.has(currency)) {
    throw new CanvasError('INVALID_CURRENCY', 'Currency must be USD, EUR, GBP, or JPY.');
  }
  const selected = new Set(state.currencies);
  if (selected.has(currency)) {
    selected.delete(currency);
  } else {
    selected.add(currency);
  }
  state.currencies = [...selected];
  return { currencies: state.currencies };
}

const actionHandlers = {
  set_period: async ({ instanceId, input }) => {
    assertInstanceId(instanceId);
    const instance = instances.get(instanceId);
    if (!instance) {
      throw new CanvasError('INSTANCE_NOT_OPEN', 'Open the canvas before changing its period.');
    }
    return updatePeriod(instance.state, input?.period);
  },
  toggle_currency: async ({ instanceId, input }) => {
    assertInstanceId(instanceId);
    const instance = instances.get(instanceId);
    if (!instance) {
      throw new CanvasError('INSTANCE_NOT_OPEN', 'Open the canvas before changing currencies.');
    }
    return toggleCurrency(instance.state, input?.currency);
  },
};

const canvases = declaration.canvases.map(canvas => createCanvas({
  ...canvas,
  actions: canvas.actions?.map(action => ({
    ...action,
    handler: actionHandlers[action.name],
  })),
  open: async ({ instanceId }) => {
    assertInstanceId(instanceId);
    const existing = instances.get(instanceId);
    if (existing?.server.listening) {
      return existing.url;
    }

    const state = defaultState();
    const server = createServer(state);
    try {
      await listen(server);
    } catch (error) {
      throw new CanvasError('OPEN_FAILED', `Unable to start the canvas server: ${error.message}`);
    }

    const address = server.address();
    const url = `http://127.0.0.1:${address.port}/`;
    instances.set(instanceId, { server, state, url });
    return url;
  },
  onClose: async ({ instanceId }) => {
    assertInstanceId(instanceId);
    const instance = instances.get(instanceId);
    if (!instance) {
      return;
    }
    await closeServer(instance);
    instances.delete(instanceId);
  },
}));

await joinSession({ canvases });
