const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const vscode = require('vscode');

const SECRET_KEY_ID = 'bugsense.projectApiKey';

/**
 * Update the VS Code status bar indicator based on whether an SDK key is configured.
 */
const refreshStatusBar = async (context, statusBarItem) => {
  const apiKey = await context.secrets.get(SECRET_KEY_ID);
  if (apiKey) {
    statusBarItem.text = '$(bug) BugSense AI: Ready';
    statusBarItem.tooltip = 'Click to run active file or manage BugSense SDK settings';
  } else {
    statusBarItem.text = '$(key) BugSense AI: Set SDK Key';
    statusBarItem.tooltip = 'Click to enter your Admin Project SDK API Key';
  }
  statusBarItem.show();
};

/**
 * Prompt the user to enter and save their BugSense Project SDK API Key in SecretStorage.
 */
const promptAndSaveSdkKey = async (context, statusBarItem) => {
  const input = await vscode.window.showInputBox({
    title: 'BugSense AI — Configure Project SDK Key',
    prompt: 'Paste your Project SDK API Key (visible to Admins in Profile Dashboard)',
    placeHolder: 'bs_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
    password: true,
    ignoreFocusOut: true,
    validateInput: (value) => {
      if (!value || !value.trim()) {
        return 'SDK API Key cannot be empty';
      }
      if (!value.trim().startsWith('bs_')) {
        return 'BugSense SDK keys start with "bs_"';
      }
      return null;
    },
  });

  if (!input) {
    return null;
  }

  const trimmed = input.trim();
  await context.secrets.store(SECRET_KEY_ID, trimmed);
  await refreshStatusBar(context, statusBarItem);
  vscode.window.showInformationMessage('BugSense AI: SDK API Key saved securely.');
  return trimmed;
};

/**
 * Execute the currently active JavaScript file with the embedded BugSense preload hook.
 */
const runActiveFileWithBugSense = async (context, statusBarItem, outputChannel) => {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    vscode.window.showWarningMessage('BugSense AI: Open a JavaScript file first to run it.');
    return;
  }

  const document = editor.document;
  if (document.languageId !== 'javascript' && !document.fileName.endsWith('.js')) {
    vscode.window.showWarningMessage('BugSense AI: Active file must be a .js file.');
    return;
  }

  if (document.isDirty) {
    await document.save();
  }

  let projectApiKey = await context.secrets.get(SECRET_KEY_ID);
  if (!projectApiKey) {
    projectApiKey = await promptAndSaveSdkKey(context, statusBarItem);
    if (!projectApiKey) {
      vscode.window.showWarningMessage('BugSense AI: Run cancelled because no SDK API Key was provided.');
      return;
    }
  }

  const config = vscode.workspace.getConfiguration('bugsense');
  const apiUrl = (config.get('apiUrl') || 'http://localhost:5000').replace(/\/+$/, '');
  const preloadPath = path.join(context.extensionPath, 'sdk', 'preload-hook.js');
  const filePath = document.fileName;

  outputChannel.clear();
  outputChannel.show(true);
  outputChannel.appendLine(`[BugSense AI] Running: ${path.basename(filePath)}`);
  outputChannel.appendLine(`[BugSense AI] Target Backend: ${apiUrl}`);
  outputChannel.appendLine('------------------------------------------------------------');

  const child = spawn('node', ['-r', preloadPath, filePath], {
    cwd: path.dirname(filePath),
    env: {
      ...process.env,
      BUGSENSE_API_URL: apiUrl,
      BUGSENSE_PROJECT_API_KEY: projectApiKey,
      BUGSENSE_SOURCE_FILE: filePath,
    },
  });

  let capturedResult = null;

  const processLine = (line, isErr = false) => {
    if (line.startsWith('__BUGSENSE_RESULT__:')) {
      const jsonStr = line.slice('__BUGSENSE_RESULT__:'.length).trim();
      try {
        capturedResult = JSON.parse(jsonStr);
      } catch {
        // ignore parse failure
      }
      return;
    }
    outputChannel.appendLine(isErr ? line : line);
  };

  let stdoutBuffer = '';
  child.stdout.on('data', (chunk) => {
    stdoutBuffer += chunk.toString();
    const lines = stdoutBuffer.split(/\r?\n/);
    stdoutBuffer = lines.pop() || '';
    for (const line of lines) {
      processLine(line, false);
    }
  });

  let stderrBuffer = '';
  child.stderr.on('data', (chunk) => {
    stderrBuffer += chunk.toString();
    const lines = stderrBuffer.split(/\r?\n/);
    stderrBuffer = lines.pop() || '';
    for (const line of lines) {
      processLine(line, true);
    }
  });

  child.on('close', (code) => {
    if (stdoutBuffer) processLine(stdoutBuffer, false);
    if (stderrBuffer) processLine(stderrBuffer, true);

    outputChannel.appendLine('------------------------------------------------------------');
    outputChannel.appendLine(`[BugSense AI] Process exited with code ${code}`);

    if (capturedResult) {
      if (capturedResult.status === 'created' && capturedResult.issue) {
        const { title, severity, assignee } = capturedResult.issue;
        const assigneeText = assignee?.name ? ` → Auto-assigned to ${assignee.name}` : '';
        vscode.window.showInformationMessage(
          `BugSense AI: Captured "${title}" (${severity})${assigneeText}`
        );
      } else if (capturedResult.status === 'duplicate_skipped') {
        const pct = Math.round((capturedResult.score || 0) * 100);
        vscode.window.showWarningMessage(
          `BugSense AI: Duplicate active bug detected (${pct}% match) — skipped creating duplicate ticket.`
        );
      } else if (capturedResult.status === 'error') {
        vscode.window.showErrorMessage(
          `BugSense AI: Failed to send error (${capturedResult.message})`
        );
      }
    } else if (code === 0) {
      vscode.window.showInformationMessage('BugSense AI: Script completed cleanly with zero runtime errors.');
    }
  });

  child.on('error', (err) => {
    outputChannel.appendLine(`[BugSense AI] Failed to launch Node.js: ${err.message}`);
    vscode.window.showErrorMessage(`BugSense AI: Could not run Node.js (${err.message})`);
  });
};

/**
 * Create a realistic sample buggy JavaScript file in the workspace for live demos.
 */
const createDemoBugFile = async () => {
  const folders = vscode.workspace.workspaceFolders;
  const targetDir = folders && folders.length > 0 ? folders[0].uri.fsPath : require('os').tmpdir();
  const demoPath = path.join(targetDir, 'bugsense-live-demo.js');

  const demoCode = `// BugSense AI — Live VS Code Demo Script
// Click the Play icon in the top-right editor bar (or run "BugSense AI: Run Active JS File")
// Uncomment one bug scenario below and run to see live AI triage & developer auto-assignment!

function processCheckout(cart) {
  console.log('Processing checkout for cart...');
  // Real runtime TypeError (auto-assigns to Shreesha - Checkout/Pricing)
  const totalPrice = cart.items[0].price * 1.18;
  return totalPrice;
}

function verifyAuthToken(token) {
  console.log('Verifying JWT auth token...');
  // Real runtime ReferenceError (auto-assigns to Vinay - Auth/JWT)
  return token === jwtSigningSecret;
}

function connectDatabase() {
  console.log('Running MongoDB schema query...');
  // Real database error (auto-assigns to Vikki - Database/Mongo)
  throw new Error('MongoServerSelectionError: database schema query timeout on users collection');
}

// Trigger Scenario 1 (Checkout bug):
processCheckout({ items: [] });

// Trigger Scenario 2 (Auth bug - comment out Scenario 1 and uncomment below):
// verifyAuthToken('eyJhbGciOiJIUzI1NiJ9');

// Trigger Scenario 3 (Database bug - comment out Scenarios 1 & 2 and uncomment below):
// connectDatabase();
`;

  fs.writeFileSync(demoPath, demoCode, 'utf8');
  const doc = await vscode.workspace.openTextDocument(demoPath);
  await vscode.window.showTextDocument(doc);
};

/**
 * VS Code extension activation entrypoint.
 */
async function activate(context) {
  const outputChannel = vscode.window.createOutputChannel('BugSense AI');
  const statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusBarItem.command = 'bugsense.quickMenu';

  await refreshStatusBar(context, statusBarItem);

  const quickMenuCmd = vscode.commands.registerCommand('bugsense.quickMenu', async () => {
    const pick = await vscode.window.showQuickPick(
      [
        { label: '$(play) Run Active JS File (Live Bug Capture)', action: 'run' },
        { label: '$(key) Set SDK API Key', action: 'key' },
        { label: '$(globe) Set Backend API URL', action: 'url' },
        { label: '$(file-code) Create Sample Buggy File for Demo', action: 'demo' },
        { label: '$(trash) Clear Stored SDK API Key', action: 'clear' },
      ],
      { placeHolder: 'BugSense AI Actions' }
    );

    if (!pick) return;
    if (pick.action === 'run') vscode.commands.executeCommand('bugsense.runActiveFile');
    else if (pick.action === 'key') vscode.commands.executeCommand('bugsense.configureKey');
    else if (pick.action === 'url') vscode.commands.executeCommand('bugsense.configureUrl');
    else if (pick.action === 'demo') vscode.commands.executeCommand('bugsense.createDemoFile');
    else if (pick.action === 'clear') vscode.commands.executeCommand('bugsense.clearKey');
  });

  const configureKeyCmd = vscode.commands.registerCommand('bugsense.configureKey', () =>
    promptAndSaveSdkKey(context, statusBarItem)
  );

  const configureUrlCmd = vscode.commands.registerCommand('bugsense.configureUrl', async () => {
    const config = vscode.workspace.getConfiguration('bugsense');
    const current = config.get('apiUrl') || 'http://localhost:5000';
    const nextUrl = await vscode.window.showInputBox({
      title: 'BugSense AI — Backend API URL',
      prompt: 'Enter the BugSense AI backend URL',
      value: current,
      ignoreFocusOut: true,
    });
    if (nextUrl && nextUrl.trim()) {
      await config.update('apiUrl', nextUrl.trim(), vscode.ConfigurationTarget.Global);
      vscode.window.showInformationMessage(`BugSense AI: Backend URL set to ${nextUrl.trim()}`);
    }
  });

  const runCmd = vscode.commands.registerCommand('bugsense.runActiveFile', () =>
    runActiveFileWithBugSense(context, statusBarItem, outputChannel)
  );

  const demoCmd = vscode.commands.registerCommand('bugsense.createDemoFile', createDemoBugFile);

  const clearCmd = vscode.commands.registerCommand('bugsense.clearKey', async () => {
    await context.secrets.delete(SECRET_KEY_ID);
    await refreshStatusBar(context, statusBarItem);
    vscode.window.showInformationMessage('BugSense AI: Stored SDK API Key cleared.');
  });

  context.subscriptions.push(
    outputChannel,
    statusBarItem,
    quickMenuCmd,
    configureKeyCmd,
    configureUrlCmd,
    runCmd,
    demoCmd,
    clearCmd
  );

  // Ask for the SDK key on first activation if not yet configured
  const existingKey = await context.secrets.get(SECRET_KEY_ID);
  if (!existingKey) {
    const choice = await vscode.window.showInformationMessage(
      'BugSense AI: Configure your Project SDK API Key to auto-capture runtime bugs from VS Code.',
      'Enter SDK Key',
      'Later'
    );
    if (choice === 'Enter SDK Key') {
      await promptAndSaveSdkKey(context, statusBarItem);
    }
  }
}

function deactivate() {}

module.exports = {
  activate,
  deactivate,
};
