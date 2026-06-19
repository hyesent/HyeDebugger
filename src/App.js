import React, { useState, useRef, useEffect } from 'react';
import Editor from '@monaco-editor/react';
import { Download, FileText, Image, Moon, Sun, Sparkles, Trash2, Copy, ChevronDown, X, Check, Terminal, AlertCircle, Play, Wand2, GitCompare, Wrench, Scissors } from 'lucide-react';
import prettier from 'prettier/standalone';
import parserBabel from 'prettier/plugins/babel';
import parserEstree from 'prettier/plugins/estree';
import parserHtml from 'prettier/plugins/html';
import parserPostcss from 'prettier/plugins/postcss';
import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';
import { GoogleGenerativeAI } from '@google/generative-ai';

const GEMINI_API_KEY = process.env.REACT_APP_GEMINI_API_KEY;

const customTheme = {
  base: 'vs-dark',
  inherit: true,
  rules: [
    { token: 'comment', foreground: '6A9955' },
    { token: 'keyword', foreground: 'C586C0' },
    { token: 'string', foreground: 'CE9178' },
    { token: 'number', foreground: 'B5CEA8' },
    { token: 'function', foreground: 'DCDCAA' },
    { token: 'variable', foreground: '9CDCFE' },
  ],
  colors: {
    'editor.background': '#0F0F14',
    'editor.foreground': '#D4D4D4',
    'editor.lineHighlightBackground': '#1A1A24',
    'editorCursor.foreground': '#AEAFAD',
    'editor.selectionBackground': '#264F78',
    'editor.selectionHighlightBackground': '#ADD6FF26',
    'editorIndentGuide.background': '#3B3B3B',
    'editorIndentGuide.activeBackground': '#5A5A5A',
  }
};

const monacoOptions = {
  fontSize: 14,
  fontFamily: 'Fira Code, JetBrains Mono, monospace',
  minimap: { enabled: false },
  lineNumbers: 'on',
  scrollBeyondLastLine: false,
  automaticLayout: true,
  wordWrap: 'on',
  tabSize: 2,
  renderLineHighlight: 'line',
  bracketPairColorization: { enabled: true },
  smoothScrolling: true,
  cursorBlinking: 'smooth',
  cursorSmoothCaretAnimation: 'on',
  roundedSelection: true,
  quickSuggestions: true,
  suggestOnTriggerCharacters: true,
  inlineSuggest: { enabled: true },
  'semanticHighlighting.enabled': true,
};

function App() {
  const [code, setCode] = useState(`const data = {};
console.log(data?.name);

function bigFunction(){
  const a=1;
  const b=2;
  console.log(a+b);
  const c=3;
  console.log(c);
}
`);
  const [language, setLanguage] = useState('javascript');
  const [error, setError] = useState('');
  const [explanation, setExplanation] = useState('');
  const [loading, setLoading] = useState(false);
  const [darkMode, setDarkMode] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [copiedIndex, setCopiedIndex] = useState(null);
  const [markers, setMarkers] = useState([]);
  const [consoleOutput, setConsoleOutput] = useState([]);
  const [showConsole, setShowConsole] = useState(false);
  const [showProblems, setShowProblems] = useState(true);
  const [showDiff, setShowDiff] = useState(false);
  const [originalCode, setOriginalCode] = useState('');
  const [aiFixedCode, setAiFixedCode] = useState('');
  const [inlineSuggestion, setInlineSuggestion] = useState('');
  const [showExportMenu, setShowExportMenu] = useState(false);
  const editorRef = useRef(null);
  const monacoRef = useRef(null);

  const handleEditorDidMount = (editor, monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;
    monaco.editor.defineTheme('hyedark', customTheme);
    monaco.editor.setTheme('hyedark');
    
    // Enable JSX + hide unused variable warnings
    monaco.languages.typescript.javascriptDefaults.setCompilerOptions({
      target: monaco.languages.typescript.ScriptTarget.ES2020,
      allowNonTsExtensions: true,
      allowJs: true,
      jsx: monaco.languages.typescript.JsxEmit.React,
      noImplicitAny: false,
      strictNullChecks: true,
    });
    
    monaco.languages.typescript.javascriptDefaults.setDiagnosticsOptions({
      noSemanticValidation: false,
      noSyntaxValidation: false,
      diagnosticCodesToIgnore: [6133, 6196, 6198, 6192] // Hide unused vars
    });

    monaco.editor.onDidChangeMarkers((uris) => {
      const model = editor.getModel();
      if (model) {
        const modelMarkers = monaco.editor.getModelMarkers({ resource: model.uri });
        setMarkers(modelMarkers);
      }
    });

    let debounceTimer;
    editor.onDidChangeModelContent(() => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(async () => {
        const position = editor.getPosition();
        const model = editor.getModel();
        const textUntilPosition = model.getValueInRange({
          startLineNumber: 1,
          startColumn: 1,
          endLineNumber: position.lineNumber,
          endColumn: position.column,
        });
        
        if (textUntilPosition.length > 10 && textUntilPosition.trim().endsWith('\n')) {
          try {
            const genAI = new GoogleGenerativeAI(GEMINI_API_KEY, { dangerouslyAllowBrowser: true });
            const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' });
            const result = await model.generateContent(`Complete this ${language} code. Return ONLY the next line, no explanation:\n\n${textUntilPosition}`);
            const suggestion = result.response.text().trim().split('\n')[0];
            setInlineSuggestion(suggestion);
          } catch {}
        }
      }, 1500);
    });

    editor.addCommand(monaco.KeyCode.Tab, () => {
      if (inlineSuggestion) {
        editor.executeEdits('', [{
          range: editor.getSelection(),
          text: inlineSuggestion,
        }]);
        setInlineSuggestion('');
      }
    });

    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, formatCode);
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, runCode);
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyD, debugWithAI);
  };

  useEffect(() => {
    if (editorRef.current && monacoRef.current) {
      const model = editorRef.current.getModel();
      if (model) {
        monacoRef.current.editor.setModelLanguage(model, language);
      }
    }
  }, [language]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (showExportMenu &&!e.target.closest('.relative')) {
        setShowExportMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showExportMenu]);

  const formatCode = async () => {
    try {
      let parser = 'babel';
      let plugins = [parserBabel, parserEstree];
      
      if (language === 'html') {
        parser = 'html';
        plugins = [parserHtml];
      } else if (language === 'css') {
        parser = 'css';
        plugins = [parserPostcss];
      } else if (language === 'json') {
        parser = 'json';
        plugins = [parserBabel, parserEstree];
      }

      const formatted = await prettier.format(code, {
        parser,
        plugins,
        semi: true,
        singleQuote: true,
        tabWidth: 2,
      });
      setCode(formatted);
      setError('Code formatted');
      setTimeout(() => setError(''), 2000);
    } catch (err) {
      setError('Format failed: ' + err.message);
    }
  };

  const splitFunction = () => {
    if (language!== 'javascript' && language!== 'typescript') {
      setError('Split function only works for JavaScript/TypeScript');
      setTimeout(() => setError(''), 2000);
      return;
    }

    setOriginalCode(code);
    let newCode = code;
    let changes = 0;

    const functionRegex = /function\s+(\w+)\s*\([^)]*\)\s*{([^}]*)}/g;
    newCode = newCode.replace(functionRegex, (match, funcName, body) => {
      const lines = body.split('\n').filter(l => l.trim());
      if (lines.length > 8) {
        changes++;
        const mid = Math.floor(lines.length / 2);
        const part1 = lines.slice(0, mid).join('\n');
        const part2 = lines.slice(mid).join('\n');
        
        return `function ${funcName}_part1() {\n${part1}\n}\n\nfunction ${funcName}_part2() {\n${part2}\n}\n\nfunction ${funcName}() {\n ${funcName}_part1();\n ${funcName}_part2();\n}`;
      }
      return match;
    });

    if (changes === 0) {
      setError('No large functions found to split');
      setTimeout(() => setError(''), 2000);
      return;
    }

    setCode(newCode);
    setAiFixedCode(newCode);
    setError(`Split ${changes} function(s) into smaller parts`);
    setTimeout(() => setError(''), 3000);
  };

  const localFix = () => {
    setOriginalCode(code);
    let fixed = code;
    let changes = [];

    markers.forEach(marker => {
      const lineIdx = marker.startLineNumber - 1;
      const lines = fixed.split('\n');
      const problemLine = lines[lineIdx];
      
      if (marker.message.includes('Property') && marker.message.includes('does not exist on type')) {
        const propMatch = marker.message.match(/Property '(\w+)' does not exist/);
        if (propMatch) {
          const propName = propMatch[1];
          const objMatch = problemLine.match(/const\s+(\w+)\s*=\s*{}|let\s+(\w+)\s*=\s*{}|var\s+(\w+)\s*=\s*{}/);
          
          if (objMatch) {
            const objName = objMatch[1] || objMatch[2] || objMatch[3];
            lines[lineIdx] = problemLine.replace('{}', `{ ${propName}: '' }`);
            changes.push(`Added missing property '${propName}' to ${objName}`);
          } else {
            lines[lineIdx] = problemLine.replace(/(\w+)\?\.\w+/, `$& || ''`);
            changes.push(`Added fallback for missing '${propName}'`);
          }
        }
      }

      if (marker.message.includes('possibly \'null\'') || marker.message.includes('possibly \'undefined\'')) {
        lines[lineIdx] = problemLine.replace(/(\w+)\.(\w+)/g, `$1?.$2`);
        changes.push('Added optional chaining for null check');
      }

      fixed = lines.join('\n');
    });

    if (changes.length === 0) {
      if (language === 'javascript') {
        const lines = fixed.split('\n');
        const fixedLines = lines.map(line => {
          const trimmed = line.trim();
          if (trimmed &&!trimmed.endsWith(';') &&!trimmed.endsWith('{') &&!trimmed.endsWith('}') && 
         !trimmed.startsWith('//') &&!trimmed.startsWith('if') &&!trimmed.startsWith('for') &&
         !trimmed.startsWith('while') &&!trimmed.startsWith('else') &&!trimmed.startsWith('function')) {
            changes.push('Added semicolon');
            return line + ';';
          }
          return line;
        });
        fixed = fixedLines.join('\n');

        const openBrackets = (fixed.match(/{/g) || []).length;
        const closeBrackets = (fixed.match(/}/g) || []).length;
        if (openBrackets > closeBrackets) {
          fixed += '\n' + '}'.repeat(openBrackets - closeBrackets);
          changes.push('Auto-closed brackets');
        }
      }
    }

    if (changes.length === 0) {
      setError('No local fixes found for these errors. Try Debug with AI');
      setTimeout(() => setError(''), 2000);
      return;
    }

    setCode(fixed);
    setAiFixedCode(fixed);
    setError(`Local Fix applied: ${changes.join(', ')}`);
    setTimeout(() => setError(''), 3000);
  };

  const runCode = () => {
    setConsoleOutput([]);
    setShowConsole(true);
    const logs = [];
    const originalLog = console.log;
    const originalError = console.error;
    
    console.log = (...args) => {
      logs.push({ type: 'log', message: args.join(' ') });
      originalLog(...args);
    };
    console.error = (...args) => {
      logs.push({ type: 'error', message: args.join(' ') });
      originalError(...args);
    };

    try {
      if (language === 'javascript') {
        new Function(code)();
      } else {
        logs.push({ type: 'info', message: `Cannot run ${language} directly. Switch to JavaScript.` });
      }
    } catch (err) {
      logs.push({ type: 'error', message: `${err.name}: ${err.message}` });
    }

    console.log = originalLog;
    console.error = originalError;
    setConsoleOutput(logs);
  };

  const debugWithAI = async () => {
    setShowModal(true);
    setOriginalCode(code);

    if (!GEMINI_API_KEY) {
      setExplanation(`API Key missing!\n\n1. Create.env file in project root\n2. Add: REACT_APP_GEMINI_API_KEY=your_key\n3. Restart npm start`);
      return;
    }

    setLoading(true);
    setExplanation('');

    try {
      const genAI = new GoogleGenerativeAI(GEMINI_API_KEY, { dangerouslyAllowBrowser: true });
      const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' });

      const markerErrors = markers.map(m => `Line ${m.startLineNumber}: ${m.message}`).join('\n');

      const prompt = `Reply EXACTLY in this format with 3 sections separated by double newlines:

What's wrong
[explain the bug in 1 sentence]

Why it happens
[explain the cause in 1-2 sentences]

Fixed code
\`\`\`${language}
[ONLY the complete corrected code, no extra text]
\`\`\`

Language: ${language}
Code:
${code}

VS Code Problems Panel Errors:
${markerErrors || 'No syntax errors detected'}`;

      const result = await model.generateContent(prompt);
      const responseText = result.response.text();
      setExplanation(responseText);
      
      const codeMatch = responseText.match(/```[\s\S]*?```/);
      if (codeMatch) {
        setAiFixedCode(codeMatch[0].replace(/```\w*\n?|```/g, '').trim());
      }
    } catch (err) {
      setExplanation(`Debug failed: ${err.message}`);
    }
    setLoading(false);
  };

  const applyQuickFix = () => {
    if (aiFixedCode) {
      setCode(aiFixedCode);
      setShowModal(false);
      setError('AI fix applied');
      setTimeout(() => setError(''), 2000);
    }
  };

  const exportAsImage = async () => {
    if (!editorRef.current) return;
    setShowExportMenu(false);
    try {
      const editorDomNode = editorRef.current.getDomNode();
      const canvas = await html2canvas(editorDomNode, {
        backgroundColor: darkMode? '#0F0F14' : '#FFFFFF',
        scale: 2
      });
      const link = document.createElement('a');
      link.download = `hyedebugger-${language}-${Date.now()}.png`;
      link.href = canvas.toDataURL();
      link.click();
      setError('Exported as Image');
      setTimeout(() => setError(''), 2000);
    } catch (err) {
      setError('Export failed: ' + err.message);
    }
  };

  const exportAsPDF = async () => {
    if (!editorRef.current) return;
    setShowExportMenu(false);
    try {
      const editorDomNode = editorRef.current.getDomNode();
      const canvas = await html2canvas(editorDomNode, {
        backgroundColor: darkMode? '#0F0F14' : '#FFFFFF',
        scale: 2
      });
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF('p', 'mm', 'a4');
      const imgWidth = 210;
      const imgHeight = (canvas.height * imgWidth) / canvas.width;
      pdf.addImage(imgData, 'PNG', 0, 0, imgWidth, imgHeight);
      pdf.save(`hyedebugger-${language}-${Date.now()}.pdf`);
      setError('Exported as PDF');
      setTimeout(() => setError(''), 2000);
    } catch (err) {
      setError('Export failed: ' + err.message);
    }
  };

  const copyToClipboard = (text, index) => {
    navigator.clipboard.writeText(text);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  const renderDropdowns = () => {
    if (!explanation &&!loading) return null;

    if (loading) {
      return <div className="p-3 rounded text-sm animate-pulse">Debugging with AI...</div>;
    }

    const sections = explanation.split('\n\n').filter(s => s.trim());
    const titles = ['1. What\'s Wrong', '2. Why It Happens', '3. Fixed Code'];

    return sections.map((section, i) => {
      const lines = section.split('\n');
      const content = lines.slice(1).join('\n');
      const codeMatch = content.match(/```[\s\S]*?```/);
      const codeToCopy = codeMatch? codeMatch[0].replace(/```\w*\n?|```/g, '') : content;

      return (
        <details key={i} open className={`rounded p-3 ${darkMode? 'bg-gray-900 border-gray-700' : 'bg-gray-100 border-gray-300'} border group`}>
          <summary className="cursor-pointer font-semibold text-purple-400 flex items-center justify-between">
            {titles[i] || lines[0]}
            <div className="flex items-center gap-2">
              <button 
                onClick={(e) => {
                  e.preventDefault();
                  copyToClipboard(codeToCopy, i);
                }}
                className="p-1 hover:bg-gray-700 rounded opacity-0 group-open:opacity-100 transition"
                title="Copy"
              >
                {copiedIndex === i? <Check size={14} className="text-green-500" /> : <Copy size={14} />}
              </button>
              <ChevronDown size={16} />
            </div>
          </summary>
          <div className="mt-3 text-sm whitespace-pre-wrap font-mono max-h-40 overflow-y-auto">
            {content}
          </div>
        </details>
      );
    });
  };

  return (
    <div className={`h-screen flex flex-col ${darkMode? 'bg-gray-900 text-gray-100' : 'bg-gray-50 text-gray-900'}`}>
      <header className={`px-4 py-3 flex items-center justify-between border-b ${darkMode? 'border-gray-700 bg-gray-800' : 'border-gray-300 bg-white'}`}>
        <div className="flex items-center gap-2">
          <Sparkles className="w-6 h-6 text-purple-500" />
          <h1 className="text-xl font-bold">Hyedebugger</h1>
        </div>
        <div className="flex gap-2">
          <div className="relative">
            <button 
              onClick={() => setShowExportMenu(!showExportMenu)} 
              className="p-2 rounded hover:bg-gray-700 flex items-center gap-1" 
              title="Export"
            >
              <Download size={18} />
              <ChevronDown size={14} />
            </button>
            
            {showExportMenu && (
              <div className={`absolute right-0 mt-2 w-40 rounded-lg shadow-lg border ${darkMode? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-300'} z-50`}>
                <button 
                  onClick={exportAsImage} 
                  className="w-full px-4 py-2 text-left text-sm hover:bg-gray-700/50 flex items-center gap-2 rounded-t-lg"
                >
                  <Image size={16} /> Image
                </button>
                <button 
                  onClick={exportAsPDF} 
                  className="w-full px-4 py-2 text-left text-sm hover:bg-gray-700/50 flex items-center gap-2 rounded-b-lg"
                >
                  <FileText size={16} /> PDF
                </button>
              </div>
            )}
          </div>
          <button onClick={() => setShowProblems(!showProblems)} className={`p-2 rounded ${showProblems? 'bg-purple-600' : 'hover:bg-gray-700'}`} title="Problems">
            <AlertCircle size={18} />
            {markers.length > 0 && <span className="ml-1 text-xs bg-red-500 px-1 rounded">{markers.length}</span>}
          </button>
          <button onClick={() => setShowConsole(!showConsole)} className={`p-2 rounded ${showConsole? 'bg-purple-600' : 'hover:bg-gray-700'}`} title="Console">
            <Terminal size={18} />
          </button>
          <button onClick={() => setDarkMode(!darkMode)} className="p-2 rounded hover:bg-gray-700">
            {darkMode? <Sun size={18} /> : <Moon size={18} />}
          </button>
        </div>
      </header>

      <div className="flex-1 flex flex-col overflow-hidden">
        <div className={`px-4 py-2 flex gap-2 border-b ${darkMode? 'border-gray-700 bg-gray-800' : 'border-gray-300 bg-white'} flex-wrap`}>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className={`px-3 py-1 rounded ${darkMode? 'bg-gray-700 border-gray-600' : 'bg-gray-100 border-gray-300'} border font-medium`}
          >
            <option value="javascript">JavaScript</option>
            <option value="typescript">TypeScript</option>
            <option value="python">Python</option>
            <option value="html">HTML</option>
            <option value="css">CSS</option>
            <option value="json">JSON</option>
          </select>
          <button onClick={runCode} className="px-3 py-1 bg-green-600 hover:bg-green-700 rounded text-white text-sm flex items-center gap-1">
            <Play size={14} /> Run
          </button>
          <button onClick={formatCode} className="px-3 py-1 bg-blue-600 hover:bg-blue-700 rounded text-white text-sm">
            Format
          </button>
          <button onClick={localFix} className="px-3 py-1 bg-yellow-600 hover:bg-yellow-700 rounded text-white text-sm flex items-center gap-1">
            <Wrench size={14} /> Local Fix
          </button>
          <button onClick={splitFunction} className="px-3 py-1 bg-indigo-600 hover:bg-indigo-700 rounded text-white text-sm flex items-center gap-1">
            <Scissors size={14} /> Split Function
          </button>
          <button onClick={debugWithAI} disabled={loading} className="px-3 py-1 bg-purple-600 hover:bg-purple-700 rounded text-white text-sm disabled:opacity-50">
            {loading? 'Debugging...' : 'Debug with AI'}
          </button>
          <button onClick={applyQuickFix} disabled={!aiFixedCode} className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 rounded text-white text-sm disabled:opacity-50 flex items-center gap-1">
            <Wand2 size={14} /> Quick Fix
          </button>
          <button onClick={() => setShowDiff(!showDiff)} disabled={!aiFixedCode} className="px-3 py-1 bg-orange-600 hover:bg-orange-700 rounded text-white text-sm disabled:opacity-50 flex items-center gap-1">
            <GitCompare size={14} /> Diff
          </button>
        </div>

        <div className="flex-1 flex flex-col">
          <div className={`flex ${showProblems? 'h-2/3' : 'h-full'}`}>
            <div className={`${showProblems? 'w-2/3' : 'w-full'} h-full`}>
              <Editor
                height="100%"
                language={language}
                path={language === 'javascript'? 'file.jsx' : 'file.tsx'}
                value={code}
                onChange={(val) => setCode(val || '')}
                options={monacoOptions}
                onMount={handleEditorDidMount}
              />
            </div>

            {showProblems && (
              <div className={`w-1/3 border-l ${darkMode? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-300'} flex flex-col`}>
                <div className={`px-3 py-2 border-b ${darkMode? 'border-gray-700' : 'border-gray-300'} font-semibold text-sm flex items-center gap-2`}>
                  <AlertCircle size={16} className="text-red-500" />
                  PROBLEMS {markers.length > 0 && `(${markers.length})`}
                </div>
                <div className="flex-1 overflow-y-auto p-2 text-xs">
                  {markers.length === 0? (
                    <div className="text-gray-500 p-2">No problems detected</div>
                  ) : (
                    markers.map((marker, i) => (
                      <div key={i} className="p-2 hover:bg-gray-700/50 rounded cursor-pointer" onClick={() => editorRef.current?.revealLineInCenter(marker.startLineNumber)}>
                        <div className="flex items-start gap-2">
                          <AlertCircle size={14} className="text-red-500 mt-0.5 flex-shrink-0" />
                          <div>
                            <div>{marker.message}</div>
                            <div className="text-gray-500">Line {marker.startLineNumber}:{marker.startColumn}</div>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {showConsole && (
            <div className={`h-1/3 border-t ${darkMode? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-300'} flex flex-col`}>
              <div className={`px-3 py-2 border-b ${darkMode? 'border-gray-700' : 'border-gray-300'} font-semibold text-sm flex items-center justify-between`}>
                <div className="flex items-center gap-2">
                  <Terminal size={16} className="text-blue-500" />
                  DEBUG CONSOLE
                </div>
                <div className="flex gap-2">
                  <button onClick={() => setConsoleOutput([])} className="text-xs hover:text-red-500">Clear</button>
                  <button onClick={() => setShowConsole(false)} className="p-1 hover:bg-gray-700 rounded">
                    <X size={14} />
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-2 text-xs font-mono">
                {consoleOutput.length === 0? (
                  <div className="text-gray-500 p-2">Click "Run" to see output</div>
                ) : (
                  consoleOutput.map((log, i) => (
                    <div key={i} className={`p-1 ${log.type === 'error'? 'text-red-400' : log.type === 'info'? 'text-blue-400' : ''}`}>
                      {log.type === 'error'? 'X ' : '> '}{log.message}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className={`px-4 py-2 text-sm ${darkMode? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-300'} border-t`}>
          {error}
        </div>
      )}

      {showDiff && aiFixedCode && (
        <div className="fixed inset-0 bg-black/80 z-50 p-4">
          <div className="h-full bg-gray-900 rounded-lg flex flex-col">
            <div className="px-4 py-2 border-b border-gray-700 flex justify-between items-center">
              <span className="font-bold">Before vs After</span>
              <button onClick={() => setShowDiff(false)} className="p-1 hover:bg-gray-700 rounded">
                <X size={20} />
              </button>
            </div>
            <div className="flex-1">
              <Editor
                height="100%"
                language={language}
                theme="hyedark"
                original={originalCode}
                modified={aiFixedCode}
                options={{
                 ...monacoOptions,
                  readOnly: true,
                  renderSideBySide: true,
                }}
                editorType="diff"
              />
            </div>
          </div>
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className={`w-full max-w-2xl max-h-96 rounded-lg shadow-2xl ${darkMode? 'bg-gray-800' : 'bg-white'} flex flex-col`}>
            <div className={`px-4 py-3 border-b flex items-center justify-between ${darkMode? 'border-gray-700' : 'border-gray-300'}`}>
              <h3 className="font-bold text-lg">AI Debug Results</h3>
              <button onClick={() => setShowModal(false)} className="p-1 hover:bg-gray-700 rounded">
                <X size={20} />
              </button>
            </div>
            <div className="p-4 overflow-y-auto flex-1">
              <div className="space-y-2">
                {renderDropdowns()}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
export default App;