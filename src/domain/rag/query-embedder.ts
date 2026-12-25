export interface QueryEmbedder {
  embed(query: string): Promise<number[]>;
}
