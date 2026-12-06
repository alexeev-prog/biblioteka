import Gio from 'gi://Gio';
import Shell from 'gi://Shell';

import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';

const BUS_NAME = 'org.biblioteka.ActiveWindow';
const OBJECT_PATH = '/org/biblioteka/ActiveWindow';

const INTERFACE_XML = `<node>
  <interface name="org.biblioteka.ActiveWindow">
    <method name="Get">
      <arg type="s" direction="out" name="app"/>
      <arg type="s" direction="out" name="title"/>
      <arg type="s" direction="out" name="className"/>
    </method>
  </interface>
</node>`;

export default class BibliotekaExtension extends Extension {
  enable() {
    this._nameId = 0;
    this._dbus = Gio.DBusExportedObject.wrapJSObject(INTERFACE_XML, {
      Get: () => {
        const win = global.display.focus_window;
        if (!win) return ['', '', ''];
        let wmClass = '';
        let appId = '';
        let appName = '';
        let title = '';
        try {
          wmClass = win.get_wm_class() || '';
        } catch {
          wmClass = '';
        }
        if (!wmClass) {
          try {
            wmClass = win.get_gtk_application_id() || '';
          } catch {
            wmClass = '';
          }
        }
        try {
          const shellApp = Shell.WindowTracker.get_default().get_window_app(win);
          if (shellApp) {
            appId = String(shellApp.get_id() || '').replace(/\.desktop$/, '');
            appName = String(shellApp.get_name() || '');
          }
        } catch {
          appId = '';
          appName = '';
        }
        try {
          title = win.get_title() || '';
        } catch {
          title = '';
        }
        const generic = new Set(['electron', 'chrome', 'chromium', 'firefox', 'gtk3']);
        const preferred = wmClass && !generic.has(String(wmClass).toLowerCase())
          ? wmClass
          : (appId || appName || wmClass);
        return [String(preferred || ''), String(title), String(wmClass || '')];
      }
    });
    this._dbus.export(Gio.DBus.session, OBJECT_PATH);
    this._nameId = Gio.bus_own_name(
      Gio.BusType.SESSION,
      BUS_NAME,
      Gio.BusNameOwnerFlags.NONE,
      null,
      null,
      null
    );
  }

  disable() {
    if (this._nameId) {
      Gio.bus_unown_name(this._nameId);
      this._nameId = 0;
    }
    if (this._dbus) {
      this._dbus.unexport();
      this._dbus = null;
    }
  }
}
