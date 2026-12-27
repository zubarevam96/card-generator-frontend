import { Component, AfterViewInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { CanvasService } from '../../../../services/canvas.service';
import { CardStorageService } from '../../../../services/card-storage.service';
import { Template } from '../../../../models/template.model';

declare var CodeMirror: any; // CodeMirror global

@Component({
  selector: 'app-template-properties',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './template-properties.component.html',
  styleUrls: ['./template-properties.component.css']
})
export class TemplatePropertiesComponent implements AfterViewInit, OnDestroy {
  private static codeMirrorLoad?: Promise<void>;

  templateName = '';
  selectedTemplate: Template | null = null;
  selectedCanvasId: string = '';
  editorFailed = false;
  private editor: any = null;
  private destroyed = false;
  private readonly subscriptions = new Subscription();

  constructor(
    private canvasService: CanvasService,
    private cardStorageService: CardStorageService
  ) {
    this.subscriptions.add(this.canvasService.selectedTemplate$.subscribe((template: Template | null) => {
      if (template) {
        this.selectedTemplate = template;
        this.templateName = template.name;
        // Read the template when the timer runs: another tab may have changed it again by then.
        setTimeout(() => this.setEditorContent(this.selectedTemplate?.templateHtml ?? ''), 0);
      }
    }));

    this.subscriptions.add(
      this.canvasService.selectedCanvas$.subscribe(canvas => (this.selectedCanvasId = canvas.id))
    );
  }

  ngAfterViewInit() {
    TemplatePropertiesComponent.loadCodeMirror()
      .then(() => {
        // The panel may have been closed while the editor was loading.
        if (!this.destroyed) this.initializeEditor();
      })
      .catch(error => {
        console.error(error);
        this.editorFailed = true;
      });
  }

  ngOnDestroy() {
    this.destroyed = true;
    this.subscriptions.unsubscribe();
  }

  /** Load CodeMirror and its HTML mode once, however many times the editor is opened. */
  private static loadCodeMirror(): Promise<void> {
    TemplatePropertiesComponent.codeMirrorLoad ??= (async () => {
      const base = 'https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.2';
      if (!(window as any).CodeMirror) {
        for (const path of ['codemirror.min.css', 'theme/eclipse.min.css']) {
          const link = document.createElement('link');
          link.rel = 'stylesheet';
          link.href = `${base}/${path}`;
          document.head.appendChild(link);
        }
        await TemplatePropertiesComponent.loadScript(`${base}/codemirror.min.js`);
      }
      await TemplatePropertiesComponent.loadScript(`${base}/mode/xml/xml.min.js`);
    })().catch(error => {
      TemplatePropertiesComponent.codeMirrorLoad = undefined; // Allow a retry on the next open
      throw error;
    });
    return TemplatePropertiesComponent.codeMirrorLoad;
  }

  private static loadScript(src: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error(`Failed to load ${src}`));
      document.head.appendChild(script);
    });
  }

  private initializeEditor() {
    if ((window as any).CodeMirror && !this.editor) {
      const editorDiv = document.getElementById('code-editor');
      if (editorDiv) {
        this.editor = (window as any).CodeMirror(editorDiv, {
          lineNumbers: true,
          mode: 'text/html',
          theme: 'eclipse',
          indentUnit: 2,
          indentWithTabs: false,
          lineWrapping: true,
          matchBrackets: true,
          autoCloseTags: true,
          height: '250px'
        });

        // Listen for changes
        this.editor.on('change', () => {
          const content = this.editor.getValue();
          this.canvasService.updateTemplateHtml(content);
        });

        // Set initial content if template is already selected
        if (this.selectedTemplate) {
          this.setEditorContent(this.selectedTemplate.templateHtml);
        }
      }
    }
  }

  private setEditorContent(content: string) {
    // Setting the same text again would move the cursor.
    if (this.editor && this.editor.getValue() !== content) {
      this.editor.setValue(content);
    }
  }

  onNameChange() {
    this.canvasService.updateTemplateName(this.templateName);
  }

  saveAsNewTemplate() {
    if (this.templateName.trim() && this.editor) {
      const content = this.editor.getValue();
      this.cardStorageService.addTemplate(this.templateName, content, this.selectedCanvasId);
      this.canvasService.closeTemplateEdit();
      this.templateName = '';
      if (this.editor) {
        this.editor.setValue('');
      }
    }
  }

  duplicateTemplate() {
    if (this.selectedTemplate && this.editor) {
      const content = this.editor.getValue();
      this.cardStorageService.addTemplate(`${this.selectedTemplate.name} copy`, content, this.selectedCanvasId);
    }
  }
}
