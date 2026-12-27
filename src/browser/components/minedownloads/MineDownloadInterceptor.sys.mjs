/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * Decides whether a download Firefox is about to save goes to aria2
 * (docs/03 section 5). Called from a small hook in HelperAppDlg.sys.mjs
 * (patch 0100). Any doubt → return false and Firefox saves as usual.
 *
 * nsIHelperAppLauncher does not expose the request, so a lightweight
 * http-on-examine-response observer remembers method / auth / referrer of
 * responses that look like downloads, keyed by URL, for a short time.
 */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";
import { MineDownloadUtils } from "moz-src:///browser/components/minedownloads/MineDownloadUtils.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  MineDownloadService:
    "moz-src:///browser/components/minedownloads/MineDownloadService.sys.mjs",
});
XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "enabled",
  "minebrowser.downloads.enabled",
  true
);
XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "minSizeKB",
  "minebrowser.downloads.minSizeKB",
  1024
);
XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "excludedExtensions",
  "minebrowser.downloads.excludeExtensions",
  "",
  null,
  value => MineDownloadUtils.parseExtensionList(value)
);
ChromeUtils.defineLazyGetter(lazy, "log", () =>
  console.createInstance({
    prefix: "MineDownloads.intercept",
    maxLogLevelPref: "minebrowser.downloads.loglevel",
  })
);

const MAX_REMEMBERED = 64;
const REMEMBER_MS = 2 * 60 * 1000;

/**
 *
 */
class Interceptor {
  /** url -> {method, hasAuthorization, referrer, time} */
  #requests = new Map();
  #observing = false;

  init() {
    if (this.#observing) {
      return;
    }
    Services.obs.addObserver(this, "http-on-examine-response");
    Services.obs.addObserver(this, "http-on-examine-cached-response");
    this.#observing = true;
  }

  uninit() {
    if (!this.#observing) {
      return;
    }
    Services.obs.removeObserver(this, "http-on-examine-response");
    Services.obs.removeObserver(this, "http-on-examine-cached-response");
    this.#observing = false;
  }

  /**
   * Cheap filter: only remember responses that may become downloads.
   *
   * @param {nsISupports} subject
   */
  observe(subject) {
    if (!lazy.enabled) {
      return;
    }
    let channel;
    try {
      channel = subject.QueryInterface(Ci.nsIHttpChannel);
    } catch {
      return;
    }
    let attachment = false;
    try {
      attachment =
        channel.contentDisposition === Ci.nsIChannel.DISPOSITION_ATTACHMENT;
    } catch {}
    const type = channel.loadInfo?.externalContentPolicyType;
    const isDocument =
      type === Ci.nsIContentPolicy.TYPE_DOCUMENT ||
      type === Ci.nsIContentPolicy.TYPE_SUBDOCUMENT;
    if (!attachment && !isDocument) {
      return;
    }
    let hasAuthorization = false;
    try {
      hasAuthorization = !!channel.getRequestHeader("Authorization");
    } catch {}
    this.remember(channel.URI.spec, {
      method: channel.requestMethod,
      hasAuthorization,
      referrer: channel.referrerInfo?.computedReferrerSpec ?? "",
    });
  }

  remember(url, info) {
    this.#requests.delete(url);
    this.#requests.set(url, { ...info, time: Date.now() });
    while (this.#requests.size > MAX_REMEMBERED) {
      this.#requests.delete(this.#requests.keys().next().value);
    }
  }

  lookup(url) {
    const info = this.#requests.get(url);
    if (!info || Date.now() - info.time > REMEMBER_MS) {
      return null;
    }
    return info;
  }

  /**
   * @param {nsIHelperAppLauncher} launcher
   * @param {string} defaultFileName name Firefox would use
   * @returns {Promise<boolean>} true when aria2 took the download; the
   *   caller must then cancel Firefox's own save.
   */
  async maybeTakeOver(launcher, defaultFileName) {
    try {
      return await this.#maybeTakeOver(launcher, defaultFileName);
    } catch (ex) {
      lazy.log.error("falling back to Firefox download", ex);
      return false;
    }
  }

  async #maybeTakeOver(launcher, defaultFileName) {
    const uri = launcher.source;
    const url = uri.spec;
    const bc = BrowsingContext.get(launcher.browsingContextId);
    const originAttributes = bc?.originAttributes ?? {};
    const request = this.lookup(url);
    const fileName = MineDownloadUtils.safeFileName(
      defaultFileName || launcher.suggestedFileName
    );
    const service = lazy.MineDownloadService;

    const decision = MineDownloadUtils.decideTakeOver({
      enabled: lazy.enabled,
      scheme: uri.scheme,
      requestKnown: !!request,
      method: request?.method,
      hasAuthorization: request?.hasAuthorization,
      contentLength: launcher.contentLength,
      minSizeKB: lazy.minSizeKB,
      excludedExtensions: lazy.excludedExtensions,
      fileName,
      proxySupported: (await service.proxyFor(url)) !== null,
      aria2Available: await service.isAria2Available(),
    });
    lazy.log.debug(`${decision.reason}: ${fileName}`);
    if (!decision.take) {
      return false;
    }

    const headers = service.headersFor(url, originAttributes);
    await service.add({
      url,
      referrer: request.referrer || bc?.currentURI?.spec || "",
      fileName,
      mime: launcher.MIMEInfo?.MIMEType ?? "",
      totalBytes: launcher.contentLength,
      headers,
      originAttributes,
      pageTitle: bc?.currentWindowGlobal?.documentTitle ?? "",
    });
    return true;
  }
}

export const MineDownloadInterceptor = new Interceptor();
