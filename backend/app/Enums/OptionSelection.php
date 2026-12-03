<?php

namespace App\Enums;

enum OptionSelection: string
{
    case Single = 'single';     // radio – exactly one choice (bread, size, protein)
    case Multiple = 'multiple'; // checkboxes / quantity steppers
}
