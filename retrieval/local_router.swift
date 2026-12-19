// Optional on-device intent classifier. No cloud model, tools, or session reuse.
import Foundation
import FoundationModels

struct Request: Decodable {
    let instructions: String
    let question: String
}
struct Result: Encodable {
    let label: String
    let input_tokens: Int?
    let output_tokens: Int?
}

if #available(macOS 26.4, *) {
    do {
        let model = SystemLanguageModel.default
        guard case .available = model.availability else { exit(2) }
        let request = try JSONDecoder().decode(Request.self, from: FileHandle.standardInput.readDataToEndOfFile())
        let session = LanguageModelSession(model: model, instructions: request.instructions)
        let response = try await session.respond(to: request.question,
            options: GenerationOptions(samplingMode: .greedy, maximumResponseTokens: 16))
        let entries = Array(session.transcript)
        let result = Result(label: response.content,
            input_tokens: try? await model.tokenCount(for: Array(entries.dropLast())),
            output_tokens: try? await model.tokenCount(for: Array(entries.suffix(1))))
        FileHandle.standardOutput.write(try JSONEncoder().encode(result))
    } catch {
        exit(1)
    }
} else { exit(2) }
