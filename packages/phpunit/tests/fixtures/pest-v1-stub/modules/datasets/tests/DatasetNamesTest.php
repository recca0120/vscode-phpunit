<?php

it('adds numbers', function ($number) {
    expect($number)->toBeInt();
})->with(['one' => [1], 'two' => [2]]);

it('adds 1+1, (really)?', function ($number) {
    expect($number)->toBeInt();
})->with([1, 2]);

it('greets a user', function ($name) {
    expect($name)->toBeString();
})->with(['Ann', 'Bob']);

it('計算加總', function ($number) {
    expect($number)->toBeInt();
})->with([1, 2]);
