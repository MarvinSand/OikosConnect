import { SCENES } from './scenes'

// Vorstellungsbild einer Funktion (eigener Chunk, lädt erst bei Bedarf)
export default function Scene({ id }) {
  const S = SCENES[id]
  return S ? <S /> : null
}
