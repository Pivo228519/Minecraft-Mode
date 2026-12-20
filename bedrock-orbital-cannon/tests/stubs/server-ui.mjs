// Заглушка @minecraft/server-ui 1.3.0: ActionFormData и ModalFormData.

export const ui = {
  queue: [],
  forms: [],
};

export const FormCancelationReason = {
  UserBusy: "UserBusy",
  UserClosed: "UserClosed",
};

function nextResponse(form, player) {
  if (ui.queue.length === 0) {
    return { canceled: true, cancelationReason: FormCancelationReason.UserClosed };
  }
  const item = ui.queue.shift();
  if (typeof item === "function") return item(form, player);
  return item;
}

export class ActionFormData {
  constructor() {
    this.kind = "action";
    this.titleText = "";
    this.bodyText = "";
    this.buttons = [];
  }
  title(text) {
    this.titleText = text;
    return this;
  }
  body(text) {
    this.bodyText = text;
    return this;
  }
  button(text, iconPath) {
    this.buttons.push({ text, iconPath });
    return this;
  }
  show(player) {
    ui.forms.push({
      kind: this.kind,
      title: this.titleText,
      body: this.bodyText,
      buttons: this.buttons.map((button) => ({ ...button })),
      player: player && player.id,
    });
    return Promise.resolve(nextResponse(this, player));
  }
}

export class ModalFormData {
  constructor() {
    this.kind = "modal";
    this.titleText = "";
    this.controls = [];
    this.submitText = "";
  }
  title(text) {
    this.titleText = text;
    return this;
  }
  textField(label, placeholder, defaultValue) {
    this.controls.push({ kind: "textField", label, placeholder, defaultValue });
    return this;
  }
  dropdown(label, options, defaultValueIndex) {
    this.controls.push({
      kind: "dropdown",
      label,
      options: Array.isArray(options) ? options.slice() : [],
      defaultValueIndex,
    });
    return this;
  }
  toggle(label, defaultValue) {
    this.controls.push({ kind: "toggle", label, defaultValue });
    return this;
  }
  submitButton(text) {
    this.submitText = text;
    return this;
  }
  show(player) {
    ui.forms.push({
      kind: this.kind,
      title: this.titleText,
      controls: this.controls.map((control) => ({ ...control })),
      submitText: this.submitText,
      player: player && player.id,
    });
    return Promise.resolve(nextResponse(this, player));
  }
}
