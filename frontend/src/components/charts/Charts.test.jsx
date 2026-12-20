import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ColumnChart } from './Charts';

describe('ColumnChart', () => {
  afterEach(cleanup);

  it('shows a column value when the column is activated', () => {
    render(
      <ColumnChart
        data={[
          { label: 'Enero', value: 1 },
          { label: 'Febrero', value: 3 }
        ]}
        format={String}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Enero: 1' }));

    expect(screen.getByText('1')).toBeTruthy();
  });
});
