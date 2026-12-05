// Every server frame decodes into the expected case.

import Foundation
import Testing
import DaycareKit

@Suite struct ServerMessageTests {
  @Test(arguments: Fixture.names(in: "server"))
  func decodesAndRoundTrips(name: String) throws {
    let message = try WireCodec.decodeServer(try Fixture.data(name))
    let again = try WireCodec.decodeServer(try JSONEncoder().encode(message))
    #expect(again == message)
  }

  @Test func welcome() throws {
    guard case .welcome(let welcome) = try WireCodec.decodeServer(Fixture.data("server/welcome")) else {
      Issue.record("Expected welcome")
      return
    }
    #expect(welcome.protocol == 1)
    #expect(welcome.epoch == "ep-1")
    #expect(welcome.resumed == false)
  }

  @Test func snapshot() throws {
    guard case .snapshot(let snapshot) = try WireCodec.decodeServer(Fixture.data("server/snapshot")) else {
      Issue.record("Expected snapshot")
      return
    }
    #expect(snapshot.seq == 4182)
    #expect(snapshot.sessions.map(\.id) == ["s-master", "s-worker", "s-chat"])
    #expect(snapshot.sessions.map(\.masterMode) == [true, false, false])
    #expect(snapshot.sessions[1].parentId == "s-master")
    #expect(snapshot.sessions[1].configDir == "/Users/me/.claude-work")
    #expect(snapshot.approvals.first?.permission?.title == "Run npm test")
    #expect(snapshot.power.battery?.minutesRemaining == 185)
    #expect(snapshot.power.lidClosed == LidClosed(enabled: false, active: false))
    #expect(snapshot.catalog?.models.map(\.id) == ["opus", "sonnet"])
    #expect(snapshot.usage?.limits.map(\.kind) == ["session", "weekly_all"])
    #expect(snapshot.usage?.limits.map(\.percent) == [42, 71.5])
    #expect(snapshot.usage?.limits.last?.resetsAt == nil)
    #expect(snapshot.usage?.fetchedAt == 1762300000000)
    #expect(snapshot.unavailable == ["codex"])
    #expect(snapshot.groups == [SessionGroup(id: "g-1", name: "Group 1", color: .teal, collapsed: false, members: ["s-master", "s-chat"])])
  }

  @Test func olderCoordinatorFieldsDefault() throws {
    var json = try #require(try Fixture.object(Fixture.data("server/snapshot")) as? [String: Any])
    json["groups"] = nil
    json["usage"] = nil
    let sessions = try #require(json["sessions"] as? [[String: Any]])
    json["sessions"] = sessions.map { $0.filter { $0.key != "masterMode" } }
    guard case .snapshot(let snapshot) = try WireCodec.decodeServer(try JSONSerialization.data(withJSONObject: json)) else {
      Issue.record("Expected snapshot")
      return
    }
    #expect(snapshot.groups.isEmpty)
    #expect(snapshot.usage == nil)
    #expect(snapshot.sessions.map(\.masterMode) == [true, false, true])
  }

  @Test func unknownEventKindDecodes() throws {
    let data = Data(#"{"type":"event","seq":9,"event":{"kind":"someday","stuff":[1]}}"#.utf8)
    #expect(try WireCodec.decodeServer(data) == .event(EventFrame(seq: 9, event: .unknown("someday"))))
  }

  @Test func emptySnapshotHasNulls() throws {
    guard case .snapshot(let snapshot) = try WireCodec.decodeServer(Fixture.data("server/snapshot-empty")) else {
      Issue.record("Expected snapshot")
      return
    }
    #expect(snapshot.catalog == nil)
    #expect(snapshot.usage == nil)
    #expect(snapshot.power.battery == nil)
    #expect(snapshot.power.lidClosed == nil)
  }

  private func event(_ name: String) throws -> MobileEvent {
    guard case .event(let frame) = try WireCodec.decodeServer(Fixture.data("server/event-\(name)")) else {
      throw CocoaError(.coderInvalidValue)
    }
    return frame.event
  }

  @Test func sessionAndRemovedEvents() throws {
    guard case .session(let session) = try event("session") else {
      throw CocoaError(.coderInvalidValue)
    }
    #expect(session.preview == "Looking at the tests now")
    guard case .removed(let removed) = try event("removed") else {
      throw CocoaError(.coderInvalidValue)
    }
    #expect(removed.parentId == "s-master")
  }

  @Test func approvalEvents() throws {
    guard case .approval(let approval) = try event("approval") else {
      throw CocoaError(.coderInvalidValue)
    }
    #expect(approval.choices.count == 3)
    guard case .approvalResolved(let resolved) = try event("approval-resolved") else {
      throw CocoaError(.coderInvalidValue)
    }
    #expect(resolved.allowed)
  }

  @Test func chatPowerCatalogMediaEvents() throws {
    guard case .chat(let chat) = try event("chat") else {
      throw CocoaError(.coderInvalidValue)
    }
    #expect(chat.entry == 42)
    guard case .power(let power) = try event("power") else {
      throw CocoaError(.coderInvalidValue)
    }
    #expect(power.mode == .whileRunning)
    guard case .catalog(let catalog) = try event("catalog") else {
      throw CocoaError(.coderInvalidValue)
    }
    #expect(catalog.permissionMode == .acceptEdits)
    #expect(catalog.defaults(masterMode: true) == ("opus", "high"))
    #expect(catalog.defaults(masterMode: false) == ("sonnet", "low"))
    guard case .media(let media) = try event("media") else {
      throw CocoaError(.coderInvalidValue)
    }
    #expect(media.items.first?.kind == .video)
    guard case .groups(let groups) = try event("groups") else {
      throw CocoaError(.coderInvalidValue)
    }
    #expect(groups.map(\.collapsed) == [true])
    guard case .usage(let usage) = try event("usage") else {
      throw CocoaError(.coderInvalidValue)
    }
    #expect(usage.limits.first == UsageLimit(kind: "session", label: "Session", percent: 42, resetsAt: "2025-11-05T03:00:00Z"))
  }

  @Test func catalogFromOlderDesktopFallsBackToMasterDefaults() throws {
    var json = try #require(try Fixture.object(Fixture.data("server/event-catalog")) as? [String: Any])
    var event = try #require(json["event"] as? [String: Any])
    let catalog = try #require(event["catalog"] as? [String: Any])
    event["catalog"] = catalog.filter { !["chatModel", "chatEffort", "masterMode"].contains($0.key) }
    json["event"] = event
    guard case .event(let frame) = try WireCodec.decodeServer(try JSONSerialization.data(withJSONObject: json)),
      case .catalog(let older) = frame.event
    else {
      Issue.record("Expected catalog event")
      return
    }
    #expect(older.chatModel == nil)
    #expect(older.masterMode == nil)
    #expect(older.defaults(masterMode: false) == ("opus", "high"))
  }

  @Test func responses() throws {
    guard case .response(let ok) = try WireCodec.decodeServer(Fixture.data("server/response-ok")) else {
      Issue.record("Expected response")
      return
    }
    guard case .success(let result, let replayed) = ok.outcome else {
      Issue.record("Expected success")
      return
    }
    #expect(replayed)
    #expect(try result.decode(SendResult.self).entry == 43)

    guard case .response(let failed) = try WireCodec.decodeServer(Fixture.data("server/response-error")) else {
      Issue.record("Expected response")
      return
    }
    #expect(failed.outcome == .failure(GatewayError(code: .rejected, message: "Session closed")))
  }

  @Test func mismatchAndError() throws {
    #expect(try WireCodec.decodeServer(Fixture.data("server/protocol-mismatch")) == .protocolMismatch(ProtocolMismatch(server: 2, client: 1)))
    guard case .error(let error) = try WireCodec.decodeServer(Fixture.data("server/error")) else {
      Issue.record("Expected error")
      return
    }
    #expect(error.error.code == .unauthorized)
  }
}
