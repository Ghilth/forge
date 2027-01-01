# Installer FORGE sur Windows

Ce guide s'adresse à quelqu'un qui n'a jamais programmé. Comptez 15 à 20 minutes la première fois. Vous allez
taper quelques commandes dans **PowerShell** : c'est une fenêtre où l'on écrit des instructions à l'ordinateur.

> **Ouvrir PowerShell** : touche Windows, tapez `PowerShell`, appuyez sur Entrée. Pour coller une commande :
> clic droit dans la fenêtre (ou Ctrl+V), puis Entrée. Pas besoin d'être administrateur.

![L'accueil de FORGE au premier lancement : « Ouvrir un dossier… » et « Nouveau projet… »](images/accueil-premier-lancement.png)

## 1. Ce qu'il vous faut

| Quoi | Pourquoi | Vous l'avez déjà ? |
|---|---|---|
| **Windows 10 ou 11** | FORGE est une application Windows. | Oui, si vous lisez ceci sur votre PC. |
| **Microsoft Edge** | FORGE s'ouvre dans une fenêtre d'Edge (Chrome marche aussi). | Installé d'office sur Windows. |
| **Node.js** (version LTS, 22 ou plus) | Le moteur qui fait tourner FORGE. | Voir l'étape 2. |
| **Claude Code**, connecté | C'est lui qui travaille ; FORGE en est la fenêtre. | Voir l'étape 3. |
| Un **compte Claude payant** (Pro, Max, Team, Enterprise…) | Le plan gratuit de Claude n'inclut pas Claude Code. | https://claude.ai |
| **Git** (facultatif mais conseillé) | Pour télécharger et mettre à jour FORGE facilement, et pour que Claude Code utilise Git Bash. | Voir l'étape 4. |

## 2. Installer Node.js

Dans PowerShell :

```powershell
winget install OpenJS.NodeJS.LTS
```

Sans `winget` : téléchargez la version **LTS** sur https://nodejs.org et installez-la (Suivant, Suivant…).

**Fermez PowerShell puis rouvrez-le**, et vérifiez :

```powershell
node --version
```

Un numéro comme `v22.…` ou plus s'affiche : c'est bon.

## 3. Installer Claude Code et vous connecter

Dans PowerShell, la commande officielle (voir https://code.claude.com/docs/fr/setup) :

```powershell
irm https://claude.ai/install.ps1 | iex
```

ou, au choix :

```powershell
winget install Anthropic.ClaudeCode
```

(Avec winget, pensez à mettre à jour de temps en temps : `winget upgrade Anthropic.ClaudeCode`. L'installation
officielle se met à jour seule.)

**Ouvrez une nouvelle fenêtre PowerShell**, puis tapez :

```powershell
claude
```

Claude Code ouvre votre navigateur pour vous connecter à votre compte Claude. Une fois connecté, tapez `/exit` (ou
fermez la fenêtre). FORGE utilisera cette connexion : vous n'aurez rien à refaire.

FORGE trouve Claude Code tout seul (installation officielle, winget ou npm). S'il ne le trouve pas, il affiche un
message qui explique quoi faire.

## 4. Télécharger FORGE

**Avec Git** (conseillé, la mise à jour sera plus simple). Installez Git si besoin :

```powershell
winget install Git.Git
```

Fermez et rouvrez PowerShell, puis choisissez où ranger FORGE, par exemple dans Documents :

```powershell
cd $HOME\Documents
git clone https://github.com/Ghilth/forge
cd forge
```

**Sans Git** : sur la page GitHub de FORGE, bouton vert **Code** > **Download ZIP**. Avant d'extraire le ZIP :
clic droit sur le fichier > **Propriétés** > cochez **Débloquer** > OK (sinon Windows se méfie des scripts qu'il
contient). Extrayez-le (clic droit > **Extraire tout…**) dans Documents, par exemple. Dans PowerShell, allez dans le
dossier extrait :

```powershell
cd $HOME\Documents\forge-main
```

FORGE marche depuis n'importe quel dossier : vous pouvez le ranger où vous voulez.

## 5. Installer les composants de FORGE

Toujours dans le dossier de FORGE :

```powershell
npm install
```

Il faut Internet. Cela prend moins d'une minute.

## 6. Créer l'icône FORGE

Dans l'Explorateur, ouvrez le dossier de FORGE, puis le dossier `scripts`. Clic droit sur **creer-raccourci.ps1** >
**Exécuter avec PowerShell**. Une fenêtre s'ouvre un instant : l'icône **FORGE** est maintenant sur le **Bureau** et
dans le **menu Démarrer**.

Si Windows refuse (« l'exécution de scripts est désactivée sur ce système »), tapez dans PowerShell, depuis le
dossier de FORGE :

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\creer-raccourci.ps1
```

(Cela autorise ce script-là, une seule fois, sans changer les réglages de Windows.)

Pour l'avoir sous la main : menu Démarrer > clic droit sur **FORGE** > **Épingler à la barre des tâches**.

## 7. Premier lancement

Double-cliquez sur l'icône **FORGE**. La fenêtre FORGE s'ouvre (aucune fenêtre noire). Pour arrêter FORGE, fermez
simplement sa fenêtre.

1. **Choisissez un projet** : cliquez sur **Ouvrir un dossier…** (un dossier qui existe déjà) ou **Nouveau projet…**
   (FORGE crée un dossier tout neuf). Claude ne travaillera **que** dans ce dossier sans vous demander.
2. **Écrivez votre demande** en bas, par exemple « Explique-moi ce projet », puis **Envoyer** (ou Entrée).
3. Quand Claude veut lancer une commande, une **carte d'autorisation** apparaît : lisez-la, puis choisissez
   **Une fois**, **Toujours (cette conversation)**, **Toujours pour ce projet** ou **Non**.

![Une carte d'autorisation : Claude demande à lancer « git push origin main » ; à droite, ce qu'il a déjà fait](images/conversation-autorisation.png)

À la fin, un **rapport de mission** résume ce qui a changé.

![Le rapport de mission : résultat, durée, fichiers modifiés, tests, autorisations](images/rapport-de-mission.png)

Vous préférez une apparence plus calme ? **Personnaliser** > univers **Sobre** (façon éditeur de code).

![L'univers « Sobre »](images/mode-sobre.png)

Envie au contraire de vous amuser en travaillant ? **Personnaliser** > **Ambiance** : choisissez votre univers
(Cyberpunk néon, Synthwave, Afrofuturisme béninois, Jeu vidéo pixel 8-bit, Jardin zen…), puis cliquez sur la note du
lecteur de musique, en haut, pour lancer la musique de cet univers ou la radio FORGE. Chaque demande réussie fait
monter votre armure, de Mark I à Mark L.

## 8. (Facultatif) La voix sur l'ordinateur

Pour dicter ou parler à FORGE (« Forge, … ») **sans que le son quitte l'ordinateur** : **Personnaliser** > **Voix** >
**Télécharger le modèle vocal** (42 Mo, une seule fois). Edge vous demandera l'accès au micro la première fois.

## 9. Mettre à jour FORGE

Fermez FORGE, puis :

- **Avec Git** : dans PowerShell, depuis le dossier de FORGE :
  ```powershell
  git pull
  npm install
  ```
- **Avec le ZIP** : téléchargez le nouveau ZIP, extrayez-le **à la place** de l'ancien dossier (vos réglages ne sont
  pas dedans : ils sont gardés), puis `npm install` dans le dossier et relancez `creer-raccourci.ps1` si le dossier a
  changé de place.

## 10. Désinstaller FORGE

1. Supprimez le dossier de FORGE.
2. Supprimez l'icône **FORGE** du Bureau, et celle du menu Démarrer (menu Démarrer > clic droit sur **FORGE** >
   **Ouvrir l'emplacement du fichier** > supprimez `FORGE`).
3. Pour effacer aussi vos réglages, règles d'autorisation et progression : collez `%APPDATA%\mon-editeur` dans la
   barre d'adresse de l'Explorateur et supprimez ce dossier.

Vos conversations appartiennent à Claude Code (dossier `%USERPROFILE%\.claude`) : elles restent, et Claude Code
aussi. Pour le désinstaller : `winget uninstall Anthropic.ClaudeCode` (installation winget) ou voir
https://code.claude.com/docs/fr/setup.

## 11. En cas de problème

**« Node.js est introuvable »** au lancement : refaites l'étape 2, puis **redémarrez l'ordinateur** (ou au moins
fermez toutes les fenêtres PowerShell) pour que Windows le trouve.

**« Claude Code est introuvable »** dans la fenêtre FORGE : refaites l'étape 3. Vérifiez dans une **nouvelle** fenêtre
PowerShell que `claude --version` affiche un numéro. Fermez FORGE et rouvrez-le. Si Claude Code est installé dans un
endroit inhabituel, vous pouvez indiquer son chemin à FORGE par la variable d'environnement `MON_EDITEUR_CLAUDE`
(chemin complet de `claude.exe`).

**Claude répond « Not logged in » ou « non connecté »** : tapez `claude` dans PowerShell et reconnectez-vous.

**Windows SmartScreen** (« Windows a protégé votre ordinateur ») en lançant un fichier de FORGE : FORGE n'est pas
signé par un éditeur connu. Cliquez sur **Informations complémentaires** > **Exécuter quand même**, seulement si vous
l'avez téléchargé depuis sa page GitHub officielle. Avec un ZIP, pensez à **Débloquer** (étape 4).

**Rien ne s'ouvre** : double-cliquez sur `FORGE.bat` dans le dossier de FORGE. Une fenêtre noire montre ce qui se
passe et l'adresse complète de la page (à coller dans Edge si la fenêtre FORGE ne vient pas). Le journal est dans
`%APPDATA%\mon-editeur\forge.log`.

**Port occupé** : FORGE utilise l'adresse `127.0.0.1:4317` ; si un autre programme l'occupe, il prend
automatiquement le port libre suivant. Rien à régler.

**L'installation (`npm install`) échoue** : vérifiez la connexion Internet et relancez la commande. Derrière un
proxy d'entreprise, demandez à votre service informatique.
