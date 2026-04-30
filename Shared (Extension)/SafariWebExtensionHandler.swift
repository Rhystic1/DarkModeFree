//
//  SafariWebExtensionHandler.swift
//  Shared (Extension)
//
//  Created by Rhystic1 on 27/04/2026.
//

import SafariServices
import os.log

final class SafariWebExtensionHandler: NSObject, NSExtensionRequestHandling {

    func beginRequest(with context: NSExtensionContext) {
        os_log(.default, "Received native message request. Returning unsupported response.")

        let response = NSExtensionItem()
        if #available(iOS 15.0, macOS 11.0, *) {
            response.userInfo = [SFExtensionMessageKey: ["supported": false]]
        } else {
            response.userInfo = ["message": ["supported": false]]
        }

        context.completeRequest(returningItems: [response], completionHandler: nil)
    }

}
