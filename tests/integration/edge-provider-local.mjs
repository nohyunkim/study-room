import http from 'node:http'

const questions = Array.from({ length: 5 }, (_, i) => ({
  question: `로컬 경로 확인 ${i + 1}?`,
  choices: ['가', '나', '다', '라'],
  answer_index: 0,
  explanation: '로컬 테스트 대역',
}))

const server = http.createServer((_req, res) => {
  const text = JSON.stringify({ questions })
  res.writeHead(200, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }))
})

server.listen(15987, '0.0.0.0', () => console.log('Local provider listening'))
