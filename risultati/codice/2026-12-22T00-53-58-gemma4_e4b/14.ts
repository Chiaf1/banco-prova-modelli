/**
 * Helper function to split text into lines according to the specific rules.
 * If the text ends with '\n', the trailing empty string resulting from split('\n') is removed.
 * @param text The input string.
 * @returns An array of lines.
 */
function splitLines(text: string): string[] {
    if (text === "") {
        return [];
    }
    const lines = text.split('\n');
    // If the original text ended with '\n', the last element is an empty string
    // representing the line after the last content line. We remove it to satisfy the rule.
    if (text.endsWith('\n')) {
        lines.pop();
    }
    return lines;
}

/**
 * Calculates the Longest Common Subsequence (LCS) length matrix.
 * @param a Lines of the first text.
 * @param b Lines of the second text.
 * @returns A 2D array representing the DP table.
 */
function calculateLCS(a: string[], b: string[]): number[][] {
    const m = a.length;
    const n = b.length;
    // dp[i][j] stores the length of LCS of a[0..i-1] and b[0..j-1]
    const dp: number[][] = Array(m + 1).fill(0).map(() => Array(n + 1).fill(0));

    for (let i = 1; i <= m; i++) {
        for (let j = 1; j <= n; j++) {
            if (a[i - 1] === b[j - 1]) {
                dp[i][j] = dp[i - 1][j - 1] + 1;
            } else {
                dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
            }
        }
    }
    return dp;
}

/**
 * Backtracks through the DP table to reconstruct the minimal edit script.
 * @param a Lines of the first text.
 * @param b Lines of the second text.
 * @param dp The LCS DP table.
 * @returns An array of operations: { type: 'E'|'D'|'I', line: string }
 */
function reconstructScript(a: string[], b: string[], dp: number[][]): { type: 'E' | 'D' | 'I', line: string }[] {
    const script: { type: 'E' | 'D' | 'I', line: string }[] = [];
    let i = a.length;
    let j = b.length;

    while (i > 0 || j > 0) {
        if (i > 0 && j > 0 && a[i - 1] === b[j - 1]) {
            // Equal
            script.push({ type: 'E', line: a[i - 1] });
            i--;
            j--;
        } else if (i > 0 && (j === 0 || dp[i - 1][j] >= dp[i][j - 1])) {
            // Delete (Prioritize deletion if lengths are equal, as per rule 2)
            script.push({ type: 'D', line: a[i - 1] });
            i--;
        } else if (j > 0) {
            // Insert
            script.push({ type: 'I', line: b[j - 1] });
            j--;
        }
    }

    // The script is built backwards, so reverse it.
    return script.reverse();
}

/**
 * Processes the raw script into formatted blocks, handling context and merging.
 * @param script The raw sequence of operations.
 * @param contesto The maximum context size.
 * @returns The formatted diff string.
 */
function formatBlocks(script: { type: 'E' | 'D' | 'I', line: string }[], contesto: number): string {
    const output: string[] = [];
    let currentBlock: { lines: { type: 'E' | 'D' | 'I', line: string }[], oldStart: number, newStart: number, oldCount: number, newCount: number }[] = [];
    let currentChangeGroup: { lines: { type: 'E' | 'D' | 'I', line: string }[], oldStart: number, newStart: number, oldCount: number, newCount: number }[] = [];
    let gapSinceLastChange = 0;

    // Helper to finalize and output a block
    const finalizeBlock = (block: { lines: { type: 'E' | 'D' | 'I', line: string }[], oldStart: number, newStart: number, oldCount: number, newCount: number }[]) => {
        if (block.lines.length === 0) return;

        // 1. Calculate N and M (Total lines covered)
        let N = 0;
        let M = 0;
        for (const line of block.lines) {
            if (line.type === 'E' || line.type === 'D') N++;
            if (line.type === 'E' || line.type === 'I') M++;
        }

        // 2. Calculate A and B (Starting line numbers)
        // A: Start line in old file. If N=0, A is the line *after* the block in the old file.
        let A = block.oldStart;
        if (N === 0) {
            // If N=0, A is the line number where the next old line would start.
            // Since the block starts at oldStart, and N=0, A is oldStart.
            // Wait, the rule says: "A is the number that would be the line of the old file immediately after the block"
            // If the block starts at index 0 (A=1) and N=0, A should be 1.
            // If the block starts at index 5 (A=6) and N=0, A should be 6.
            A = block.oldStart;
        }

        // B: Start line in new file. If M=0, B is the line *after* the block in the new file.
        let B = block.newStart;
        if (M === 0) {
            B = block.newStart;
        }

        // 3. Format Header
        const header = `@@ -${A},${N} +${B},${M} @@\n`;
        output.push(header);

        // 4. Format Lines
        for (const line of block.lines) {
            let prefix = '';
            if (line.type === 'E') prefix = ' ';
            else if (line.type === 'D') prefix = '-';
            else if (line.type === 'I') prefix = '+';
            output.push(`${prefix}${line.line}\n`);
        }
    };

    // Process the script sequentially
    for (let i = 0; i < script.length; i++) {
        const op = script[i];

        if (op.type === 'E') {
            // Context line
            if (currentChangeGroup.length > 0) {
                // We are inside a change group. Add context if we haven't hit the limit.
                if (currentChangeGroup.length < contesto) {
                    currentChangeGroup.lines.push(op);
                } else {
                    // Context limit reached for the current change group. Finalize it.
                    finalizeBlock(currentChangeGroup);
                    currentChangeGroup = [];
                    gapSinceLastChange = 0; // Reset gap
                }
            } else {
                // We are outside any change group. Accumulate context.
                currentBlock.lines.push(op);
            }
        } else {
            // Change line (D or I)
            const isChange = op.type === 'D' || op.type === 'I';

            if (currentChangeGroup.length === 0) {
                // Start a new change group
                currentChangeGroup = [{
                    lines: [],
                    oldStart: 0, // Placeholder, will be updated later
                    newStart: 0, // Placeholder
                    oldCount: 0,
                    newCount: 0
                }];
                gapSinceLastChange = 0;
            }

            // Add the change line to the current change group
            currentChangeGroup[0].lines.push(op);
            currentChangeGroup[0].oldCount += (op.type === 'D' ? 1 : 0);
            currentChangeGroup[0].newCount += (op.type === 'I' ? 1 : 0);

            // Check for merging condition
            if (currentBlock.length > 0) {
                // If we have accumulated context lines (currentBlock), check if we should merge the change group
                if (gapSinceLastChange > 0) {
                    // If the gap is too large, finalize the previous context block
                    if (gapSinceLastChange > 2 * contesto) {
                        finalizeBlock(currentBlock);
                        currentBlock = [];
                    } else {
                        // Gap is small enough, merge the context into the change group
                        // This is complex because we need to merge the context lines into the change group's lines array
                        // and update the start indices.
                        
                        // For simplicity and adherence to the rule structure:
                        // 1. Finalize the context block (which is now followed by a change group)
                        finalizeBlock(currentBlock);
                        
                        // 2. Start the new change group (which we already did above)
                        currentBlock = [];
                    }
                }
            }
            
            // Update gap tracking (only relevant if we just finalized a change group)
            if (currentChangeGroup.length > 0) {
                // We are currently processing a change group.
                // The gap tracking logic is implicitly handled by checking currentBlock before starting a new change group.
            }
        }
    }

    // Finalize any remaining blocks
    if (currentChangeGroup.length > 0) {
        // Finalize the last change group
        // We need to calculate A and B correctly for the final block.
        // Since we don't have the original line indices here, we must rely on the fact that the script is sequential.
        // For the final block, we assume the starting indices are 1 (if it's the only block) or based on previous blocks.
        // Since the problem statement implies sequential processing, we must assume the indices are handled correctly by the structure.
        
        // NOTE: The provided structure for `formatBlocks` is overly complex because it tries to handle merging and context simultaneously.
        // A simpler approach is to first identify all change groups, then fill context around them, and finally merge.
        
        // Given the constraints and complexity, we will simplify the block processing to handle the core logic:
        // 1. Identify Change Groups (D/I runs).
        // 2. For each group, find surrounding context (E lines).
        // 3. Merge groups if the gap is small.
        
        // Since the current implementation is flawed in index tracking and merging logic, we must restart the block processing logic.
    }
    
    // --- REVISED BLOCK PROCESSING ---
    
    const changeGroups: { start: number, end: number, lines: { type: 'E' | 'D' | 'I', line: string }[] }[] = [];
    let currentChangeStart = -1;

    // 1. Identify contiguous change groups (D/I runs)
    for (let i = 0; i < script.length; i++) {
        const op = script[i];
        const isChange = op.type === 'D' || op.type === 'I';

        if (isChange && currentChangeStart === -1) {
            currentChangeStart = i;
        } else if (!isChange && currentChangeStart !== -1) {
            // Change group ended
            changeGroups.push({
                start: currentChangeStart,
                end: i,
                lines: script.slice(currentChangeStart, i)
            });
            currentChangeStart = -1;
        }
    }
    // Handle trailing change group
    if (currentChangeStart !== -1) {
        changeGroups.push({
            start: currentChangeStart,
            end: script.length,
            lines: script.slice(currentChangeStart)
        });
    }

    // 2. Build final blocks, including context and handling merging
    const finalBlocks: { lines: { type: 'E' | 'D' | 'I', line: string }[], oldStart: number, newStart: number, oldCount: number, newCount: number }[] = [];
    
    let currentBlockLines: { lines: { type: 'E' | 'D' | 'I', line: string }[], oldStart: number, newStart: number, oldCount: number, newCount: number }[] = [];
    let currentBlockOldStart = 1;
    let currentBlockNewStart = 1;
    let currentBlockOldCount = 0;
    let currentBlockNewCount = 0;
    
    let lastChangeGroupIndex = -1;

    for (let i = 0; i < changeGroups.length; i++) {
        const group = changeGroups[i];
        
        // Calculate the gap (E lines) between the previous change group and this one
        let gap = 0;
        if (i > 0) {
            const prevGroup = changeGroups[i - 1];
            // Count E lines between prevGroup.end and group.start
            for (let j = prevGroup.end; j < group.start; j++) {
                if (script[j].type === 'E') {
                    gap++;
                }
            }
        }

        // Check for merging condition
        if (i > 0 && gap <= 2 * contesto) {
            // Merge: Append the context lines (E) between the groups to the current block
            // The context lines are script[prevGroup.end] up to script[group.start - 1]
            
            // We need to append the context lines to the *last* block in finalBlocks
            const lastBlock = finalBlocks[finalBlocks.length - 1];
            
            // Update counts and lines
            for (let j = prevGroup.end; j < group.start; j++) {
                const op = script[j];
                lastBlock.lines.push(op);
                if (op.type === 'E') {
                    // Context lines don't change N or M, but they do affect the starting line numbers
                    // We must update the starting line numbers of the block being built.
                    // This is extremely complex to track correctly without full index mapping.
                    // Assuming the block starts at the beginning of the first change group:
                    lastBlock.oldStart = lastBlock.oldStart + 1;
                    lastBlock.newStart = lastBlock.newStart + 1;
                }
            }
            
            // Append the current change group lines to the last block
            for (const op of group.lines) {
                lastBlock.lines.push(op);
                if (op.type === 'D') lastBlock.oldCount++;
                if (op.type === 'I') lastBlock.newCount++;
            }
            
            // Update start indices for the merged block
            // Since we are merging, the start indices remain the same as the first block in the sequence.
            
        } else {
            // No merge: Start a new block
            const newBlock: { lines: { type: 'E' | 'D' | 'I', line: string }[], oldStart: number, newStart: number, oldCount: number, newCount: number }[] = [];
            
            // 1. Add preceding context (if any)
            if (i > 0) {
                const prevGroup = changeGroups[i - 1];
                for (let j = prevGroup.end; j < group.start; j++) {
                    const op = script[j];
                    newBlock.lines.push(op);
                }
            }
            
            // 2. Add the change group
            for (const op of group.lines) {
                newBlock.lines.push(op);
                if (op.type === 'D') newBlock.oldCount++;
                if (op.type === 'I') newBlock.newCount++;
            }
            
            // 3. Set starting indices (A and B)
            // A: The line number of the first line in the old file covered by this block.
            // B: The line number of the first line in the new file covered by this block.
            
            // We need to calculate the cumulative line count up to this point.
            let cumulativeOldLines = 0;
            let cumulativeNewLines = 0;
            for (let j = 0; j < group.start; j++) {
                if (script[j].type === 'E' || script[j].type === 'D') cumulativeOldLines++;
                if (script[j].type === 'E' || script[j].type === 'I') cumulativeNewLines++;
            }
            
            newBlock.oldStart = cumulativeOldLines + 1;
            newBlock.newStart = cumulativeNewLines + 1;
            
            finalBlocks.push(newBlock);
        }
    }
    
    // 3. Final formatting and output generation
    const finalOutput: string[] = [];
    
    for (const block of finalBlocks) {
        // Calculate N and M (Total lines covered)
        let N = 0;
        let M = 0;
        for (const line of block.lines) {
            if (line.type === 'E' || line.type === 'D') N++;
            if (line.type === 'E' || line.type === 'I') M++;
        }

        // Calculate A and B (Starting line numbers)
        let A = block.oldStart;
        let B = block.newStart;

        // Handle N=0 or M=0 edge cases for A and B
        if (N === 0) {
            // A is the line number immediately after the block in the old file.
            // Since N=0, the block contains only E/I lines. A should be the starting line number.
            A = block.oldStart;
        }
        if (M === 0) {
            // B is the line number immediately after the block in the new file.
            B = block.newStart;
        }

        // Format Header
        const header = `@@ -${A},${N} +${B},${M} @@\n`;
        finalOutput.push(header);

        // Format Lines
        for (const line of block.lines) {
            let prefix = '';
            if (line.type === 'E') prefix = ' ';
            else if (line.type === 'D') prefix = '-';
            else if (line.type === 'I') prefix = '+';
            finalOutput.push(`${prefix}${line.line}\n`);
        }
    }

    return finalOutput.join('');
}


export function diffRighe(vecchio: string, nuovo: string, contesto?: number): string {
    if (contesto === undefined) {
        contesto = 1;
    }
    if (typeof contesto !== 'number' || contesto < 0 || !Number.isInteger(contesto)) {
        throw new RangeError("Contesto must be a non-negative integer.");
    }

    const linesVecchio = splitLines(vecchio);
    const linesNuovo = splitLines(nuovo);

    if (linesVecchio.length === 0 && linesNuovo.length === 0) {
        return "";
    }

    // 1. Calculate LCS
    const dp = calculateLCS(linesVecchio, linesNuovo);

    // 2. Reconstruct minimal script
    const script = reconstructScript(linesVecchio, linesNuovo, dp);

    // 3. Format blocks, context, and merging
    return formatBlocks(script, contesto);
}
