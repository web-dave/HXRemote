import { Component, computed, Signal, signal } from '@angular/core';
import { data } from './data';
import { JsonPipe } from '@angular/common';

export interface IBlock {
  _position: number;
  _model: string;
  name: string;
  [key: string]: number | string | boolean;
}

@Component({
  selector: 'hx-preset-editor',
  imports: [JsonPipe],
  styleUrl: './preset-editor.component.scss',
  templateUrl: './preset-editor.component.html',
  //   template: `
  //     <table>
  //       <th>pos</th>
  //       <th>Name</th>
  //       <th>path</th>
  //       <tbody>
  //         @for (block of sortedData(); track $index) {
  //           <tr>
  //             <td>{{ block['_position'] }}</td>
  //             <td>{{ block['_model'] }}</td>
  //             <td>{{ block['_path'] }}</td>
  //           </tr>
  //         }
  //       </tbody>
  //     </table>

  //     <pre>{{ inputs() | json }}</pre>
  //   `,
})
export class PresetEditorComponent {
  positions = signal([
    [2, 3],
    [4, 5],
    [6, 7],
    [8, 9],
    [10, 11],
    [12, 13],
    [14, 15],
    [16, 17],
  ]);

  presetData = signal(data.data.tone.dsp0);

  sortedData: Signal<IBlock[]> = computed(() =>
    Object.entries(this.presetData())
      .map(([name, value]) => {
        const valueMap = Object.entries(value).map(([k, v]) => {
          const _k = k.replace('@', '_');
          return [_k, v];
        });
        const betterValue = Object.fromEntries(valueMap);

        return { ...betterValue, name };
      })
      .sort((p, n) => p._position - n._position),
  );

  blocks: Signal<{
    path1: {
      [key: number]: IBlock | undefined;
    };
    path2: {
      [key: number]: IBlock | undefined;
    };
    route: {
      [key: number]: IBlock | undefined;
    };
  }> = computed(() => {
    const data: {
      path1: {
        [key: number]: IBlock | undefined;
      };
      path2: {
        [key: number]: IBlock | undefined;
      };
      route: {
        [key: number]: IBlock | undefined;
      };
    } = {
      path1: {
        0: undefined,
        1: undefined,
        2: undefined,
        3: undefined,
        4: undefined,
        5: undefined,
        6: undefined,
        7: undefined,
      },
      path2: {
        0: undefined,
        1: undefined,
        2: undefined,
        3: undefined,
        4: undefined,
        5: undefined,
        6: undefined,
        7: undefined,
      },
      route: {
        0: undefined,
        1: undefined,
        2: undefined,
        3: undefined,
        4: undefined,
        5: undefined,
        6: undefined,
        7: undefined,
      },
    };
    console.log(this.sortedData());
    this.sortedData()
      .filter((n) => !(n['name'] as string).startsWith('input'))
      .filter((n) => !(n['name'] as string).startsWith('output'))
      .forEach((block) => {
        const pos = block['_position'] as number;
        const path = block['_path'] as number;
        console.log(pos, block['_model'], block['_path'], path == 1);
        if (path == 1) {
          data.path2[pos] = block;
        } else if (path == 0) {
          data.path1[pos] = block;
        } else {
          data.route[pos] = block;
        }
        // if (block['_path'] == 2) {
        //   data[pos][1] = block;
        // } else {
        //   data[pos][0] = block;
        // }
        // data[pos].push(block);
      });
    console.log(data);
    return data;
  });

  path0 = computed(() => this.blocks().path1);
  path1 = computed(() => this.blocks().path2);
  routeing = computed(() => {
    const data: {
      blocks: {
        [key: number]: IBlock | undefined;
      };
      start: number;
      end: number;
    } = {
      blocks: this.blocks().route,
      start: -1,
      end: -1,
    };
    data.start = Object.values(data.blocks).findIndex((v: IBlock | undefined) => !!v);
    data.end = Object.values(data.blocks).findLastIndex((v: IBlock | undefined) => !!v);

    return data;
  });

  blox = computed(() =>
    this.sortedData().filter((b) => {
      return (b['name'] as string).startsWith('block');
    }),
  );

  noBlox = computed(() =>
    this.sortedData().filter((b) => {
      return !(b['name'] as string).startsWith('block');
    }),
  );

  inputs = computed(() =>
    this.noBlox()
      .filter((n) => (n['name'] as string).startsWith('input'))
      .sort((a, b) => (a['name'] as string).localeCompare(b['name'] as string)),
  );
  outputs = computed(() =>
    this.noBlox()
      .filter((n) => (n['name'] as string).startsWith('output'))
      .sort((a, b) => (a['name'] as string).localeCompare(b['name'] as string)),
  );

  getName(block?: IBlock) {
    return block?.name;
  }
}
