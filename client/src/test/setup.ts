import { cleanup, configure } from "@testing-library/react";
import { afterEach } from "vitest";

// jsdom does not implement modal dialogs or scrolling.
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.open = true;
};
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
  this.open = false;
};
window.scrollTo = () => {};

// Waiting for a screen to appear: the default 1 second is too short on a busy machine.
configure({ asyncUtilTimeout: 5000 });

afterEach(cleanup);
