import type { ShortcutAction } from '@agent-core/tui';
import type { CodingSubmissionResult } from '../application/contracts.js';
import type { CodingAgentTuiMessage } from './messages.js';

export interface InteractiveCommandChoice {
  readonly value: string;
  readonly description: string;
}

type ApplicationCommandName =
  | '/permissions'
  | '/trust'
  | '/temperature'
  | '/steer'
  | '/follow'
  | '/stop'
  | '/status'
  | '/debug';
export type InteractiveCommandName =
  | ApplicationCommandName
  | '/help'
  | '/collaboration'
  | '/model'
  | '/provider'
  | '/login'
  | '/reasoning'
  | '/settings'
  | '/statusline'
  | '/sessions'
  | '/new'
  | '/name'
  | '/search'
  | '/attach'
  | '/drafts'
  | '/queue'
  | '/branches'
  | '/changes'
  | '/export'
  | '/source'
  | '/tools'
  | '/context'
  | '/memory'
  | '/processes'
  | '/editor'
  | '/recovery'
  | '/exit';
export type InteractiveCommandGroup = 'Compose' | 'Review' | 'Continue' | 'Configure';

export type InteractiveCommandEntry = {
  readonly group: InteractiveCommandGroup;
  readonly description: string;
  readonly value: 'none' | 'optional' | 'required';
  readonly choices?: readonly InteractiveCommandChoice[];
} & (
  | { readonly kind: 'application'; readonly name: ApplicationCommandName }
  | {
      readonly kind: 'interface';
      readonly name: InteractiveCommandName;
      readonly message: CodingAgentTuiMessage;
    }
);

export interface InteractiveCommandResult {
  readonly message: string;
  readonly action?: CodingAgentTuiMessage;
  readonly submission?: {
    readonly acceptance: Exclude<CodingSubmissionResult, { readonly kind: 'rejected' }>;
    readonly text: string;
  };
}

function commandGroup(name: InteractiveCommandName): InteractiveCommandGroup {
  if (['/attach', '/drafts', '/editor', '/steer', '/follow'].includes(name)) return 'Compose';
  if (['/search', '/changes', '/export', '/source', '/tools', '/context', '/memory', '/status', '/debug'].includes(name)) return 'Review';
  if (['/sessions', '/new', '/name', '/queue', '/branches', '/processes', '/recovery', '/stop', '/collaboration', '/exit'].includes(name)) return 'Continue';
  return 'Configure';
}

const action = (
  name: InteractiveCommandName,
  description: string,
  message: CodingAgentTuiMessage
): InteractiveCommandEntry => ({ kind: 'interface', name, group: commandGroup(name), description, message, value: 'none' });
const command = (
  name: ApplicationCommandName,
  description: string,
  value: InteractiveCommandEntry['value'],
  choices?: readonly InteractiveCommandChoice[]
): InteractiveCommandEntry => ({
  kind: 'application',
  name,
  group: commandGroup(name),
  description,
  value,
  ...(choices === undefined ? {} : { choices })
});

export const INTERACTIVE_COMMAND_REGISTRY = {
  '/help': action('/help', 'Search commands and keyboard shortcuts.', { type: 'overlay.open', overlay: 'help' }),
  '/model': action('/model', 'Choose provider, model and reasoning.', {
    type: 'configuration.open',
    target: 'model'
  }),
  '/provider': action('/provider', 'Choose provider and model.', {
    type: 'configuration.open',
    target: 'provider'
  }),
  '/login': action('/login', 'Manage provider credentials.', {
    type: 'configuration.open',
    target: 'authentication'
  }),
  '/reasoning': action('/reasoning', 'Configure supported model reasoning.', {
    type: 'configuration.open',
    target: 'reasoning'
  }),
  '/settings': action('/settings', 'Configure presentation.', { type: 'preferences.open' }),
  '/statusline': action('/statusline', 'Customize the status line and appearance.', {
    type: 'preferences.open'
  }),
  '/sessions': action('/sessions', 'Choose a saved conversation.', {
    type: 'panel.open',
    panel: 'sessions'
  }),
  '/name': action('/name', 'Name this conversation.', { type: 'session-name.open' }),
  '/new': action('/new', 'Start a new conversation.', { type: 'session.new' }),
  '/search': action('/search', 'Search recorded conversation.', {
    type: 'overlay.open',
    overlay: 'search'
  }),
  '/attach': action('/attach', 'Add or inspect draft attachments.', { type: 'attachments.open' }),
  '/drafts': action('/drafts', 'Recall a prior prompt or recovered draft.', {
    type: 'recall.open'
  }),
  '/queue': action('/queue', 'Inspect, edit or cancel queued input.', {
    type: 'queue.open'
  }),
  '/branches': action('/branches', 'Branch recorded conversation history.', {
    type: 'panel.open',
    panel: 'branches'
  }),
  '/changes': action('/changes', 'Inspect recorded workspace changes.', {
    type: 'panel.open',
    panel: 'changes'
  }),
  '/export': action('/export', 'Export the loaded conversation pages locally.', {
    type: 'conversation.export'
  }),
  '/source': action('/source', 'Inspect original conversation source.', {
    type: 'inspector.open'
  }),
  '/tools': action('/tools', 'Toggle tool details.', { type: 'tools.toggle' }),
  '/processes': action('/processes', 'Inspect command processes, send input or terminate.', {
    type: 'processes.open'
  }),
  '/editor': action('/editor', 'Edit the draft in an external editor.', {
    type: 'composer.external-editor'
  }),
  '/recovery': action('/recovery', 'Inspect a paused run and its available actions.', {
    type: 'recovery.open'
  }),
  '/exit': action('/exit', 'Close the terminal interface.', { type: 'application.exit' }),
  '/permissions': command('/permissions', 'Choose authority for new runs.', 'required', [
    { value: 'read_only', description: 'Inspect the host project without edits or commands.' },
    {
      value: 'full_host',
      description: 'Work across directories and run commands with host account and network access.'
    }
  ]),
  '/trust': command('/trust', 'Choose the workspace trust decision.', 'required', [
    {
      value: 'trusted',
      description: 'Admit this workspace for model and tool use.'
    }
  ]),
  '/temperature': command('/temperature', 'Set supported provider temperature.', 'required'),
  '/steer': command('/steer', 'Steer the active run.', 'required'),
  '/follow': command('/follow', 'Queue a follow-up after active work.', 'required'),
  '/memory': action('/memory', 'Inspect retained material, submit corrections and control future use.', { type: 'material.open' }),
  '/context': action('/context', 'Inspect effective context and available resources.', {
    type: 'context.open'
  }),
  '/stop': command('/stop', 'Interrupt active work.', 'optional'),
  '/collaboration': action('/collaboration', 'Inspect participants and control their exact sessions and runs.', { type: 'collaboration.open' }),
  '/status': command('/status', 'Inspect setup, configuration and session status.', 'none'),
  '/debug': command('/debug', 'Inspect runtime diagnostics.', 'none')
} satisfies Record<InteractiveCommandName, InteractiveCommandEntry>;

export const INTERACTIVE_COMMANDS: readonly InteractiveCommandEntry[] = Object.freeze(
  Object.values(INTERACTIVE_COMMAND_REGISTRY)
);

export function parseInteractiveCommandLine(line: string):
  | { readonly kind: 'interface'; readonly message: CodingAgentTuiMessage }
  | {
      readonly kind: 'application';
      readonly command: ApplicationCommandName;
      readonly value: string;
    } {
  const trimmed = line.trim();
  const separator = trimmed.search(/\s/u);
  const name = separator < 0 ? trimmed : trimmed.slice(0, separator);
  const value = separator < 0 ? '' : trimmed.slice(separator).trim();
  const specification = INTERACTIVE_COMMANDS.find((entry) => entry.name === name);
  if (specification === undefined) throw new Error(`Unknown command: ${name}`);
  if (specification.value === 'required' && !value) throw new Error(`${name} requires a value.`);
  if (specification.value === 'none' && value) throw new Error(`${name} does not accept a value.`);
  return specification.kind === 'interface'
    ? { kind: 'interface', message: specification.message }
    : { kind: 'application', command: specification.name, value };
}

export const CODING_SHORTCUTS: readonly ShortcutAction[] = [
  {
    id: 'commands',
    label: 'Commands',
    bindings: ['commands', 'close-commands']
  },
  {
    id: 'tools',
    label: 'Tool output',
    bindings: ['tool-output']
  },
  {
    id: 'reasoning',
    label: 'Reasoning visibility',
    bindings: ['reasoning']
  },
  {
    id: 'search',
    label: 'Search history',
    bindings: ['search']
  },
  { id: 'editor', label: 'External editor', bindings: ['external-editor'] },
  { id: 'help', label: 'Keyboard help', bindings: ['help'] },
  { id: 'sessions', label: 'Saved conversations', bindings: ['sessions'] },
  { id: 'branches', label: 'Branch conversation', bindings: ['branches'] },
  { id: 'changes', label: 'Review changes', bindings: ['changes'] },
  { id: 'previous-message', label: 'Previous message', bindings: ['previous-message'] },
  { id: 'next-message', label: 'Next message', bindings: ['next-message'] },
  { id: 'previous-match', label: 'Previous search match', bindings: ['previous-match'] },
  { id: 'next-match', label: 'Next search match', bindings: ['next-match', 'more-search-results'] },
  { id: 'older-history', label: 'Load older history', bindings: ['older-history'] },
  { id: 'newer-history', label: 'Load newer history', bindings: ['newer-history'] },
  { id: 'follow-output', label: 'Follow latest output', bindings: ['follow-latest-output'] },
  { id: 'submit', label: 'Send or queue message', bindings: ['composer-submit'] },
  { id: 'steer', label: 'Steer active work', bindings: ['steer-active-run'] },
  { id: 'follow-up', label: 'Queue follow-up', bindings: ['queue-follow-up'] },
  { id: 'completion', label: 'Complete command or reference', bindings: ['complete-command-or-path'] },
  // Ctrl+C remains a fixed cancellation fallback even when Esc is remapped.
  { id: 'interrupt', label: 'Interrupt active work', bindings: ['interrupt'] },
  { id: 'exit', label: 'Exit with an empty draft', bindings: ['exit'] }
];
