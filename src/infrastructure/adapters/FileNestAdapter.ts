export class FileNestAdapter {
  async put(path: string, data: string | Buffer) {
    return { url: `filenest://${path}` };
  }
}
