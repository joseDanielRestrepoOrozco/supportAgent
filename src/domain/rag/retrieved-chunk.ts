export interface RetrievedChunk {
  readonly id: string;
  readonly sectionId: string;
  readonly heading: string;
  readonly level: number;
  readonly chunkIndex: number;
  readonly content: string;
}

export interface RankedChunk extends RetrievedChunk {
  readonly relevanceScore: number;
}
