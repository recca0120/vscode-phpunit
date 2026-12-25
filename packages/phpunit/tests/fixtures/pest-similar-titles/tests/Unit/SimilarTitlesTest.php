<?php

describe('math', function () {
    it('adds 10', function () {
        expect(5 + 5)->toBe(10);
    });

    it('adds 1000', function () {
        expect(500 + 500)->toBe(1000);
    });

    it('subtracts 10', function (int $number) {
        expect($number - 10)->toBe(0);
    })->with([10]);
});
