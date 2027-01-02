import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { openCodingApplication } from '@ismail-elkorchi/coding-agent';
import { providerFailureText } from '@agent-core/tui';
import { offlineCodex } from '../../test-helpers/codex.js';
import { createWorkspace, trust } from './fixtures/scripted-cli.js';

test('a failed Codex fetch retries generation without repeating completed commands',
  { skip: process.platform !== 'linux', timeout: 30_000 }, async (t) => {
    const reasoning = {
      type: 'reasoning', id: 'reasoning-original', encrypted_content: 'original-opaque+/=', summary: []
    };
    let attempts = 0;
    let recordedResult;
    const provider = await offlineCodex(t, (request) => {
      attempts++;
      if (attempts === 1) return [reasoning, {
        type: 'function_call', call_id: 'command-once', name: 'exec_command',
        arguments: JSON.stringify({
          command: "printf 'once\\n' >> invocation-count.txt; printf inspected", workdir: '.'
        })
      }];
      const result = request.input.find((item) => item.type === 'function_call_output');
      assert.equal(result.call_id, 'command-once');
      assert.deepEqual(request.input.filter((item) => item.type === 'reasoning'), [reasoning]);
      if (attempts === 2) {
        recordedResult = result;
        throw new TypeError('fetch failed', {
          cause: Object.assign(new Error('other side closed'), { code: 'UND_ERR_SOCKET' })
        });
      }
      assert.equal(attempts, 3);
      assert.deepEqual(result, recordedResult);
      return 'Inspection complete.';
    });
    const fixture = await createWorkspace({ tools: ['exec_command'], checks: [] });
    let application;
    t.after(async () => {
      await application?.close();
      await fixture.close();
    });
    await trust(fixture);
    application = await openCodingApplication({
      root: fixture.root, stateRoot: fixture.stateRoot, providerEndpoint: provider.endpoint,
      provider: 'openai-codex', model: 'gpt-6-astra', permissionMode: 'full_host'
    });
    const progress = [];
    application.subscribe((event) => {
      if (event.type === 'run.progress') progress.push(event.event);
    });
    await application.start();
    const submitted = await application.submit({ task: 'Inspect the workspace.' });
    const completed = await submitted.completion;
    assert.equal(completed.terminal?.executionStatus, 'completed', JSON.stringify(completed));
    assert.equal(attempts, 3);
    assert.equal(await readFile(path.join(fixture.root, 'invocation-count.txt'), 'utf8'), 'once\n');
    const observations = (await application.readSession()).history.entries.filter(
      (entry) => entry.type === 'observation'
    );
    assert.equal(observations.length, 1);
    const failure = progress.find((event) => event.type === 'model.failed');
    assert.equal(failure.diagnostic.causeSummary.rootCauseCode, 'UND_ERR_SOCKET');
    assert.match(providerFailureText(failure.diagnostic), /UND_ERR_SOCKET: other side closed/);
    assert(progress.some((event) => event.type === 'assistant.status' && event.message.includes('Retrying')));
  }
);

test('exhausted Codex generation retries end the run and allow a new message',
  { skip: process.platform !== 'linux', timeout: 30_000 }, async (t) => {
    let attempts = 0;
    const provider = await offlineCodex(t, () => {
      if (++attempts <= 3) throw new TypeError('fetch failed', {
        cause: Object.assign(new Error('other side closed'), { code: 'UND_ERR_SOCKET' })
      });
      return 'Response available again.';
    });
    const fixture = await createWorkspace({ tools: [], checks: [] });
    let application;
    t.after(async () => {
      await application?.close();
      await fixture.close();
    });
    await trust(fixture);
    application = await openCodingApplication({
      root: fixture.root, stateRoot: fixture.stateRoot, providerEndpoint: provider.endpoint,
      provider: 'openai-codex', model: 'gpt-6-astra', permissionMode: 'read_only'
    });
    const failures = [];
    application.subscribe((event) => {
      if (event.type === 'run.progress' && event.event.type === 'model.failed')
        failures.push(event.event);
    });
    await application.start();
    const failed = await application.submit({ task: 'Answer this question.' });
    const result = await failed.completion;
    assert.equal(result.state, 'ended');
    assert.equal(result.terminal.executionStatus, 'failed');
    assert.equal(result.terminal.terminationReason, 'provider_error');
    assert.equal(attempts, 3);
    assert.equal(failures.length, 3);
    const next = await application.submit({ task: 'Try again.' });
    assert.equal(next.kind, 'started');
    assert.equal((await next.completion).terminal.executionStatus, 'completed');
    assert.equal(attempts, 4);
  }
);

test('OpenRouter reasoning runs have room for tools and leave failed drafts out of retries',
  { skip: process.platform !== 'linux', timeout: 30_000 }, async t => {
    const model = 'fixture/reasoner';
    const requests = [];
    const priorKey = process.env.OPENROUTER_API_KEY;
    process.env.OPENROUTER_API_KEY = 'offline';
    t.after(() => {
      if (priorKey === undefined) delete process.env.OPENROUTER_API_KEY;
      else process.env.OPENROUTER_API_KEY = priorKey;
    });
    t.mock.method(globalThis, 'fetch', async (url, init) => {
      if (String(url).endsWith('/models')) return Response.json({ data: [{
        id: model, context_length: 1_048_576, top_provider: { max_completion_tokens: 393_216 },
        architecture: { input_modalities: ['text'], output_modalities: ['text'] },
        supported_parameters: ['max_tokens', 'reasoning', 'tools'],
        reasoning: { supported_efforts: ['low', 'none'] }
      }] });
      const request = JSON.parse(init.body);
      requests.push(request);
      const first = requests.length === 1;
      const delta = first ? { reasoning: 'unfinished draft' } : { content: 'Done.' };
      const payload = { id: 'r' + requests.length, model, choices: [{
        delta, finish_reason: first ? 'length' : 'stop'
      }] };
      return new Response(`data: ${JSON.stringify(payload)}\n\ndata: [DONE]\n\n`,
        { headers: { 'Content-Type': 'text/event-stream' } });
    });
    const f = await createWorkspace({ tools: ['read_files'], checks: [] });
    await trust(f);
    const app = await openCodingApplication({ root: f.root, stateRoot: f.stateRoot, provider: 'openrouter',
      providerEndpoint: 'https://offline.invalid', model, reasoning: { strategy: 'effort', effort: 'low' } });
    t.after(async () => { await app.close(); await f.close(); });
    await app.start();
    const first = await (await app.submit({ task: 'Create the page.' })).completion;
    assert.equal(first.terminal.terminationReason, 'model_output_limit', JSON.stringify(first));
    assert.equal(requests.length, 1);
    assert.equal(requests[0].max_tokens, 131_072);
    const next = await (await app.submit({ task: 'Continue.' })).completion;
    assert.equal(next.terminal.executionStatus, 'completed', JSON.stringify(next));
    assert.equal(requests.length, 2);
    assert.match(JSON.stringify(requests[1].messages), /Create the page/);
    assert.doesNotMatch(JSON.stringify(requests[1].messages), /unfinished draft/);
  });
