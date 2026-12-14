export function endsWithLineContinuation(line: string): boolean {
    let index = line.length - 1;

    while (index >= 0 && line[index] === '\\') {
        index -= 1;
    }

    return (line.length - 1 - index) % 2 === 1;
}
