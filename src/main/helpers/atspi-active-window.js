imports.gi.versions.Atspi = '2.0';

const Atspi = imports.gi.Atspi;
const GLib = imports.gi.GLib;
const Gio = imports.gi.Gio;
const GioUnix = imports.gi.GioUnix;

const output = new Gio.DataOutputStream({
  base_stream: GioUnix.OutputStream.new(1, false)
});

function emit(value) {
  try {
    output.put_string(`${JSON.stringify(value)}\n`, null);
    output.flush(null);
  } catch {
    // The parent may have closed the pipe.
  }
}

function safe(fn, fallback = null) {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

function roleOf(node) {
  return safe(() => node.get_role_name(), '') || '';
}

function frameOf(node) {
  let current = node;
  for (let depth = 0; depth < 14 && current; depth += 1) {
    const role = roleOf(current);
    if (role === 'frame' || role === 'window' || role === 'dialog') return current;
    current = safe(() => current.get_parent(), null);
  }
  return null;
}

const initialized = safe(() => Atspi.init(), -1);
if (initialized !== 0) {
  emit({ type: 'error', message: 'Atspi.init() failed' });
  imports.system.exit(1);
}

let lastSignature = '';

function activeWindowFrom(event) {
  if (event.type === 'object:state-changed:active') {
    const detail = String(event.detail1 ?? '');
    if (detail === '0' || detail === 'false') return null;
  } else if (event.type !== 'window:activate') {
    return null;
  }
  const source = event.source;
  if (!source) return null;
  const frame = frameOf(source);
  if (!frame) return null;
  const appAccessible = safe(() => frame.get_application(), null);
  const app = safe(() => appAccessible?.get_name(), '') || '';
  if (!app || app === 'gnome-shell' || app === 'mutter-x11-frames') return null;
  const title = safe(() => frame.get_name(), '') || '';
  return {
    app: String(app).slice(0, 120),
    title: String(title).slice(0, 300),
    role: roleOf(frame)
  };
}

const listener = Atspi.EventListener.new((event) => {
  const active = activeWindowFrom(event);
  if (!active) return;
  const signature = `${active.app}|${active.title}`;
  if (signature === lastSignature) return;
  lastSignature = signature;
  emit({
    type: 'active',
    app: active.app,
    title: active.title,
    role: active.role,
    event: event.type
  });
});

for (const eventType of ['window:activate', 'object:state-changed:active']) {
  try {
    listener.register(eventType);
  } catch (error) {
    emit({ type: 'warning', message: String(error) });
  }
}

emit({ type: 'ready', backend: 'atspi', version: 1 });
emit({ type: 'listening' });

GLib.MainLoop.new(null, false).run();
