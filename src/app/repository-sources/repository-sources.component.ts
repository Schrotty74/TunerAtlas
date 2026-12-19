import {ChangeDetectionStrategy, Component, inject, signal} from '@angular/core';
import {isTauri} from '@tauri-apps/api/core';
import {save} from '@tauri-apps/plugin-dialog';
import {writeTextFile} from '@tauri-apps/plugin-fs';
import {RepositorySourcesService} from '../core/services/repository-sources.service';
import {SettingsBackupService} from '../core/services/settings-backup.service';
import {RepositorySyncService} from '../core/services/repository-sync.service';
import {NgbModal} from '@ng-bootstrap/ng-bootstrap';
import {MessageDialogComponent} from '../shared/components/message-dialog/message-dialog.component';
import {FormsModule} from '@angular/forms';

@Component({
    selector: 'app-repository-sources', standalone: true,
    imports: [FormsModule],
    templateUrl: './repository-sources.component.html',
    styleUrl: './repository-sources.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RepositorySourcesComponent {
    readonly sources = inject(RepositorySourcesService);
    readonly sync = inject(RepositorySyncService);
    private readonly modals = inject(NgbModal);
    private readonly settingsBackup = inject(SettingsBackupService);
    readonly name = signal('');
    readonly url = signal('');
    readonly busy = signal(false);
    readonly error = signal('');
    readonly status = signal('');

    addSource(event: Event): void {
        event.preventDefault();
        this.error.set('');
        this.status.set('');
        try {
            this.sources.add(this.name(), this.url());
            this.name.set('');
            this.url.set('');
            this.status.set('Source added. Select it under Apps > Available to load its catalog.');
        } catch (error) { this.error.set((error as Error).message); }
    }

    async removeSource(id: string): Promise<void> {
        const source = this.sources.sources().find(item => item.id === id && !item.builtIn);
        if (!source) return;
        if (!this.sync.targetId()) {
            this.sources.remove(id);
            return;
        }
        const confirmed = await MessageDialogComponent.open(this.modals, {
            title: 'Remove package source?',
            message: `Remove ${source.name} from TunerAtlas and the linked TV?`,
            positive: 'Remove from both',
            negative: 'Cancel',
            positiveStyle: 'danger',
        }).result.catch(() => false);
        if (confirmed === true) await this.sync.sync({remove: [source.url]});
    }

    async backup(): Promise<void> {
        this.busy.set(true);
        this.error.set('');
        this.status.set('');
        try {
            const text = this.sources.exportBackup();
            if (isTauri()) {
                const target = await save({title: 'Back up package sources', defaultPath: 'webos-dev-manager-sources.json',
                    filters: [{name: 'JSON backup', extensions: ['json']}]});
                if (!target) return;
                await writeTextFile(target, text);
            } else {
                const url = URL.createObjectURL(new Blob([text], {type: 'application/json'}));
                const link = document.createElement('a');
                link.href = url;
                link.download = 'webos-dev-manager-sources.json';
                link.click();
                setTimeout(() => URL.revokeObjectURL(url), 0);
            }
            this.status.set('Sources backup saved.');
        } catch { this.error.set('The sources backup could not be saved.'); }
        finally { this.busy.set(false); }
    }

    async restore(event: Event): Promise<void> {
        const input = event.target as HTMLInputElement;
        const file = input.files?.[0];
        if (!file) return;
        this.busy.set(true);
        this.error.set('');
        this.status.set('');
        try {
            if (file.size > 1_048_576) throw new Error('The sources backup is too large.');
            const added = this.sources.restoreBackup(await file.text());
            this.status.set(`Backup restored: ${added} sources added. Existing sources were kept and duplicates skipped.`);
        } catch (error) { this.error.set((error as Error).message); }
        finally { input.value = ''; this.busy.set(false); }
    }

    async backupSettings(): Promise<void> {
        await this.saveBackup(this.settingsBackup.exportBackup(), 'webos-dev-manager-settings.json',
            'Back up app settings', 'Settings backup saved.');
    }

    async restoreSettings(event: Event): Promise<void> {
        const input = event.target as HTMLInputElement;
        const file = input.files?.[0];
        if (!file) return;
        this.busy.set(true);
        this.error.set('');
        this.status.set('');
        try {
            if (file.size > 1_048_576) throw new Error('The settings backup is too large (maximum 1 MiB).');
            const added = this.settingsBackup.restoreBackup(await file.text());
            this.status.set(`Settings restored. ${added} sources added; existing sources were kept and duplicates skipped.`);
        } catch (error) {
            this.error.set((error as Error).message || 'The settings backup could not be restored.');
        } finally {
            input.value = '';
            this.busy.set(false);
        }
    }

    private async saveBackup(text: string, filename: string, title: string, success: string): Promise<void> {
        this.busy.set(true);
        this.error.set('');
        this.status.set('');
        try {
            if (isTauri()) {
                const target = await save({title, defaultPath: filename,
                    filters: [{name: 'JSON backup', extensions: ['json']}]});
                if (!target) return;
                await writeTextFile(target, text);
            } else {
                const url = URL.createObjectURL(new Blob([text], {type: 'application/json'}));
                const link = document.createElement('a');
                link.href = url;
                link.download = filename;
                link.click();
                setTimeout(() => URL.revokeObjectURL(url), 0);
            }
            this.status.set(success);
        } catch {
            this.error.set('The settings backup could not be saved.');
        } finally {
            this.busy.set(false);
        }
    }
}
