// @ts-check
// « Ouvrir un dossier… » : le vrai sélecteur de dossier de Windows (celui de l'Explorateur, comme VS Code).
// Un navigateur ne donne jamais le chemin d'un dossier choisi (showDirectoryPicker n'en rend pas) : c'est donc le
// serveur qui ouvre la boîte, par un PowerShell caché. Le script est une CONSTANTE (passée encodée, -EncodedCommand :
// aucun guillemet à échapper) ; le dossier de départ et le titre lui arrivent par l'environnement, jamais dans le
// texte du script — aucune injection possible. Une seule boîte à la fois ; elle se ferme seule au bout de 5 minutes.

import { execFile } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

export const DELAI_DIALOGUE_MS = 5 * 60 * 1000;
export const TITRE_DIALOGUE = 'Choisir le dossier du projet — FORGE';

/**
 * Boîte moderne (IFileOpenDialog, FOS_PICKFOLDERS), possédée par une fenêtre invisible « toujours au premier plan » :
 * elle s'ouvre DEVANT la fenêtre de FORGE. Sortie : « OK:<chemin> » (UTF-8) ou « ANNULE ».
 */
export const SCRIPT_DIALOGUE = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class ForgeDossier {
  [ComImport, Guid("DC1C5A9C-E88A-4dde-A5A1-60F82A20AEF7")] class FileOpenDialogCo {}
  [ComImport, Guid("42f85136-db7e-439c-85f1-e4075d135fc8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IFileOpenDialog {
    [PreserveSig] int Show(IntPtr hwnd);
    void SetFileTypes(uint c, IntPtr f);
    void SetFileTypeIndex(uint i);
    void GetFileTypeIndex(out uint i);
    void Advise(IntPtr p, out uint c);
    void Unadvise(uint c);
    void SetOptions(uint fos);
    void GetOptions(out uint fos);
    void SetDefaultFolder(IShellItem psi);
    void SetFolder(IShellItem psi);
    void GetFolder(out IShellItem ppsi);
    void GetCurrentSelection(out IShellItem ppsi);
    void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string n);
    void GetFileName([MarshalAs(UnmanagedType.LPWStr)] out string n);
    void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string t);
    void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string t);
    void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string t);
    void GetResult(out IShellItem ppsi);
  }
  [ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IShellItem {
    void BindToHandler(IntPtr pbc, ref Guid bhid, ref Guid riid, out IntPtr ppv);
    void GetParent(out IShellItem ppsi);
    void GetDisplayName(uint sigdn, [MarshalAs(UnmanagedType.LPWStr)] out string nom);
    void GetAttributes(uint mask, out uint attribs);
    void Compare(IShellItem psi, uint hint, out int order);
  }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
  static extern void SHCreateItemFromParsingName(string chemin, IntPtr pbc, ref Guid riid, [MarshalAs(UnmanagedType.Interface)] out IShellItem item);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  public static string Choisir(IntPtr proprietaire, string depart, string titre) {
    IFileOpenDialog d = (IFileOpenDialog)new FileOpenDialogCo();
    d.SetOptions(0x20 | 0x40 | 0x800); // dossiers seulement, système de fichiers, chemin existant
    d.SetTitle(titre);
    d.SetOkButtonLabel("Choisir ce dossier");
    if (!String.IsNullOrEmpty(depart)) {
      try { Guid g = typeof(IShellItem).GUID; IShellItem s; SHCreateItemFromParsingName(depart, IntPtr.Zero, ref g, out s); d.SetFolder(s); } catch { }
    }
    int hr = d.Show(proprietaire);
    if (hr == unchecked((int)0x800704C7)) return null; // annulé
    if (hr != 0) Marshal.ThrowExceptionForHR(hr);
    IShellItem r; d.GetResult(out r);
    string chemin; r.GetDisplayName(0x80058000, out chemin); // SIGDN_FILESYSPATH
    return chemin;
  }
}
'@
[void][ForgeDossier]::SetProcessDPIAware()
# Propriétaire : fenêtre « toujours au premier plan » rendue invisible par une région vide (pas par l'opacité : une
# fenêtre transparente cache aussi la boîte), posée là où la boîte s'ouvrira, vers le milieu de l'écran.
$f = New-Object System.Windows.Forms.Form
$f.TopMost = $true; $f.ShowInTaskbar = $false; $f.FormBorderStyle = 'None'; $f.StartPosition = 'Manual'
$z = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
$f.Location = New-Object System.Drawing.Point(($z.X + [int]($z.Width / 4)), ($z.Y + [int]($z.Height / 5)))
$f.Region = New-Object System.Drawing.Region(New-Object System.Drawing.Rectangle(0, 0, 0, 0))
$f.Show(); $f.Activate()
$c = [ForgeDossier]::Choisir($f.Handle, $env:FORGE_DOSSIER_DEPART, $env:FORGE_DOSSIER_TITRE)
$f.Close()
if ($c) { [Console]::Out.Write('OK:' + $c) } else { [Console]::Out.Write('ANNULE') }
`;

/** Arguments de powershell.exe : le script constant, encodé (UTF-16LE puis base64, comme l'attend -EncodedCommand). */
export function argumentsPowershell() {
  return ['-NoProfile', '-STA', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden',
    '-EncodedCommand', Buffer.from(SCRIPT_DIALOGUE, 'utf16le').toString('base64')];
}

/**
 * Lit la sortie du script. @param {string} sortie
 * @returns {string|null} chemin choisi, null si annulé @throws si la sortie est illisible
 */
export function lireSortie(sortie) {
  const s = String(sortie ?? '').replace(/^﻿/, '').trim();
  if (s === 'ANNULE') return null;
  if (s.startsWith('OK:') && s.length > 3) return s.slice(3);
  throw new Error('Réponse illisible du sélecteur de dossier');
}

/**
 * @typedef {(env: NodeJS.ProcessEnv, delai: number) => {fini: Promise<string>, tuer: () => void}} Executeur
 * Lance la boîte ; `fini` donne la sortie standard (rejetée si le processus échoue ou dépasse le délai).
 */

/** @type {Executeur} */
const executeurPowershell = (env, delai) => {
  /** @type {import('node:child_process').ChildProcess|null} */
  let enfant = null;
  const fini = new Promise((ok, ko) => {
    enfant = execFile('powershell.exe', argumentsPowershell(), {
      env, windowsHide: true, timeout: delai, killSignal: 'SIGKILL', encoding: 'utf8', shell: false, maxBuffer: 64 * 1024,
    }, (err, sortie) => { if (err) ko(err); else ok(String(sortie)); });
  });
  return { fini: /** @type {Promise<string>} */ (fini), tuer: () => { try { /** @type {any} */ (enfant)?.kill('SIGKILL'); } catch { /* parti */ } } };
};

export class DialogueDossier {
  /** @param {{executer?: Executeur, delai?: number}} [o] */
  constructor(o = {}) {
    this.executer = o.executer ?? executeurPowershell;
    this.delai = o.delai ?? DELAI_DIALOGUE_MS;
    /** @type {null|(() => void)} */
    this.enCours = null;
  }

  get ouvert() { return this.enCours !== null; }

  /**
   * Ouvre la boîte. @param {{depart?: string, titre?: string}} [o]
   * @returns {Promise<string|null>} chemin choisi ou null (annulé) @throws {Error & {statut: 409}} si une boîte est déjà ouverte
   */
  async choisir(o = {}) {
    if (this.enCours) throw Object.assign(new Error('Une fenêtre de choix de dossier est déjà ouverte'), { statut: 409 });
    const depart = o.depart && path.isAbsolute(o.depart) ? o.depart : path.join(os.homedir(), 'Documents');
    const env = { ...process.env, FORGE_DOSSIER_DEPART: depart, FORGE_DOSSIER_TITRE: o.titre ?? TITRE_DIALOGUE };
    const { fini, tuer } = this.executer(env, this.delai);
    this.enCours = tuer;
    try {
      return lireSortie(await fini);
    } catch (err) {
      if (/** @type {any} */ (err).killed) return null; // délai dépassé ou FORGE qui s'arrête : comme une annulation
      throw Object.assign(new Error('Le sélecteur de dossier de Windows n’a pas pu s’ouvrir'), { statut: 500 });
    } finally {
      this.enCours = null;
    }
  }

  /** Ferme la boîte ouverte (arrêt de FORGE). */
  fermer() { this.enCours?.(); }
}
