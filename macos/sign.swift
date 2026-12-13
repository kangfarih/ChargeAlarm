#!/usr/bin/env swift
// Signs releases for the in-app updater. The private key stays in the login Keychain and is never printed.
//   swift sign.swift create              make the key once, and print the public key
//   swift sign.swift sign <file.dmg>     write <file.dmg>.sig
import CryptoKit
import Foundation
import Security

let item: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
                           kSecAttrService as String: "ChargeAlarm update signing",
                           kSecAttrAccount as String: "ed25519"]

func storedKey() -> Curve25519.Signing.PrivateKey? {
    var query = item
    query[kSecReturnData as String] = true
    var result: CFTypeRef?
    guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess, let data = result as? Data
    else { return nil }
    return try? Curve25519.Signing.PrivateKey(rawRepresentation: data)
}

func fail(_ message: String) -> Never {
    FileHandle.standardError.write(Data((message + "\n").utf8))
    exit(1)
}

let arguments = Array(CommandLine.arguments.dropFirst())
switch arguments.first {
case "create":
    if storedKey() == nil {
        var new = item
        new[kSecValueData as String] = Curve25519.Signing.PrivateKey().rawRepresentation
        guard SecItemAdd(new as CFDictionary, nil) == errSecSuccess else { fail("Could not save the key") }
    }
    guard let key = storedKey() else { fail("Could not read the key") }
    print(key.publicKey.rawRepresentation.base64EncodedString())
case "sign" where arguments.count == 2:
    guard let key = storedKey() else { fail("No signing key in the Keychain, so this build is not signed") }
    let file = URL(fileURLWithPath: arguments[1])
    do {
        let signature = try key.signature(for: Data(contentsOf: file))
        try signature.base64EncodedString().write(to: file.appendingPathExtension("sig"), atomically: true, encoding: .utf8)
    } catch { fail("Signing failed: \(error)") }
    print("Signed \(file.lastPathComponent)")
default:
    fail("Usage: swift sign.swift create | sign <file>")
}
