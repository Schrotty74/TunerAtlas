import {Component, Inject, Injector, StaticProvider, Type, ChangeDetectionStrategy} from '@angular/core';
import {NgbActiveModal, NgbModal, NgbModalRef} from '@ng-bootstrap/ng-bootstrap';
import {isFunction} from "lodash-es";

@Component({
    selector: 'app-message-dialog',
    templateUrl: './message-dialog.component.html',
    styleUrls: ['./message-dialog.component.scss'],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class MessageDialogComponent implements MessageDialogConfig {
    title: string = '';
    message: string | Type<unknown> = '';
    positive: string = '';
    positiveDisabled?: boolean;
    positiveAction?: () => unknown;
    negative?: string;
    negativeDisabled?: boolean;
    negativeAction?: () => unknown;
    alternative?: string;
    alternativeDisabled?: boolean;
    alternativeAction?: () => unknown;
    autofocus?: 'positive' | 'negative' | 'alternative';
    positiveStyle?: ButtonStyle = 'primary';
    messageExtras?: Record<string, unknown>;
    messageInjector?: Injector;
    error?: unknown;

    constructor(
        public modal: NgbActiveModal,
        @Inject('config') config: MessageDialogConfig
    ) {
        Object.assign(this, config);
        let providers: StaticProvider[] = [];
        if (this.messageExtras) {
            providers = Object.getOwnPropertyNames(this.messageExtras).map(name => ({
                provide: name,
                useValue: this.messageExtras && this.messageExtras[name]
            }));
        }
        this.messageInjector = Injector.create({
            providers: [
                {provide: MessageDialogComponent, useValue: this},
                ...providers
            ]
        });
    }

    get messageType(): 'string' | 'component' | null {
        if (typeof this.message === 'string') {
            return 'string';
        } else if (typeof this.message === 'function') {
            return 'component';
        } else {
            return null;
        }
    }

    static open(service: NgbModal, config: MessageDialogConfig): NgbModalRef {
        return service.open(MessageDialogComponent, {
            centered: true,
            size: config.size || 'lg',
            scrollable: true,
            beforeDismiss: () => {
                if (isFunction(config.cancellable)) {
                    return config.cancellable();
                }
                return config.cancellable !== false;
            },
            injector: Injector.create({
                providers: [{provide: 'config', useValue: config}]
            })
        });
    }

    positiveClicked() {
        this.modal.close(this.positiveAction?.() ?? true);
    }

    negativeClicked() {
        this.modal.close(this.negativeAction?.() ?? false);
    }

    alternativeClicked() {
        this.modal.close(this.alternativeAction?.() ?? null);
    }

}

type ButtonStyle = 'danger' | 'primary';

export interface MessageDialogConfig {
    title?: string;
    message: string | Type<unknown>;
    positive: string;
    negative?: string;
    alternative?: string;
    cancellable?: boolean | (() => boolean | Promise<boolean>);
    autofocus?: 'positive' | 'negative' | 'alternative';
    positiveStyle?: ButtonStyle;
    error?: unknown;
    size?: 'sm' | 'md' | 'lg' | 'xl';
    messageExtras?: Record<string, unknown>;
}
